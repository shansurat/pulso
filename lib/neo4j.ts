import neo4j, { Driver, Session } from 'neo4j-driver';

export interface Neo4jConfig {
  uri: string;
  user: string;
  password: string;
  database: string | undefined;
}

interface CachedDriverEntry {
  driver: Driver;
  fingerprint: string;
}

const DRIVER_CONFIG = {
  connectionTimeout: 20_000,
  connectionAcquisitionTimeout: 25_000,
  maxTransactionRetryTime: 20_000,
  maxConnectionLifetime: 10 * 60 * 1000,
  connectionLivenessCheckTimeout: 30_000,
  maxConnectionPoolSize: 20,
} as const;

const DISCOVERY_ERROR_RE =
  /Could not perform discovery|No routing servers available|Connection was closed|Connection acquisition timed out|Failed to connect/i;

declare global {
  var neo4jDriverEntry: CachedDriverEntry | undefined;
}

let prodDriverEntry: CachedDriverEntry | undefined;

function getStoredEntry(): CachedDriverEntry | undefined {
  return process.env.NODE_ENV === 'production' ? prodDriverEntry : globalThis.neo4jDriverEntry;
}

function setStoredEntry(entry: CachedDriverEntry | undefined): void {
  if (process.env.NODE_ENV === 'production') {
    prodDriverEntry = entry;
  } else {
    globalThis.neo4jDriverEntry = entry;
  }
}

export function getNeo4jConfig(): Neo4jConfig {
  const uri = process.env.NEO4J_URI?.trim() || '';
  const user = process.env.NEO4J_USERNAME?.trim() || '';
  const password = process.env.NEO4J_PASSWORD || '';
  const database = process.env.NEO4J_DATABASE?.trim() || undefined;
  return { uri, user, password, database };
}

export function isNeo4jConfigured(): boolean {
  const { uri, user, password } = getNeo4jConfig();
  return Boolean(uri && user && password);
}

function getSafeTargetSummary(): string {
  const { uri, database } = getNeo4jConfig();
  let host = 'unconfigured';
  if (uri) {
    try {
      const normalized = uri.replace(/^(neo4j|bolt)(\+s|\+ssc)?:\/\//i, 'https://');
      host = new URL(normalized).host || uri;
    } catch {
      host = uri.replace(/\/\/[^@]+@/, '//');
    }
  }
  return `host=${host}, database=${database ?? 'default database'}`;
}

export function getNeo4jDriver(): Driver {
  const { uri, user, password, database } = getNeo4jConfig();
  if (!uri || !user || !password) {
    throw new Error('Neo4j environment variables are not configured');
  }

  const fingerprint = `${uri}|${user}|${database ?? ''}`;
  const existing = getStoredEntry();
  if (existing && existing.fingerprint === fingerprint) {
    return existing.driver;
  }

  if (existing) {
    void existing.driver.close().catch(() => {});
  }

  // Pass a fresh copy because neo4j-driver mutates the config object in-place when parsing neo4j+s://
  const driver = neo4j.driver(uri, neo4j.auth.basic(user, password), { ...DRIVER_CONFIG });
  setStoredEntry({ driver, fingerprint });
  return driver;
}

/**
 * Closes and clears the cached driver so the next operation performs a fresh
 * DNS + TLS + Bolt routing discovery. Passing `failedDriver` ensures concurrent
 * callers never tear down a newly rebuilt driver.
 */
export async function resetNeo4jDriver(failedDriver?: Driver): Promise<void> {
  const existing = getStoredEntry();
  if (!existing) return;
  if (failedDriver && existing.driver !== failedDriver) return;

  setStoredEntry(undefined);
  try {
    await existing.driver.close();
  } catch {
    // Ignore close errors on already-broken sockets
  }
}

export function getNeo4jSession(mode: 'READ' | 'WRITE' = 'WRITE'): Session {
  const { database } = getNeo4jConfig();
  return getNeo4jDriver().session({
    defaultAccessMode: mode === 'READ' ? neo4j.session.READ : neo4j.session.WRITE,
    ...(database ? { database } : {}),
  });
}

export function isDiscoveryOrConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: unknown; message?: unknown };
  if (err.code === 'ServiceUnavailable' || err.code === 'SessionExpired') {
    return true;
  }
  return typeof err.message === 'string' && DISCOVERY_ERROR_RE.test(err.message);
}

/**
 * Runs an operation with a managed Neo4j session, automatically closing it and
 * retrying once with a freshly reset driver if a stale-routing / discovery error occurs.
 */
export async function withNeo4jSession<T>(
  mode: 'READ' | 'WRITE',
  fn: (session: Session) => Promise<T>
): Promise<T> {
  const runOnce = async (): Promise<{ result: T; driver: Driver }> => {
    const activeDriver = getNeo4jDriver();
    const { database } = getNeo4jConfig();
    const session = activeDriver.session({
      defaultAccessMode: mode === 'READ' ? neo4j.session.READ : neo4j.session.WRITE,
      ...(database ? { database } : {}),
    });
    try {
      const result = await fn(session);
      return { result, driver: activeDriver };
    } catch (error) {
      throw Object.assign(new Error('__neo4j_attempt_failed__'), {
        originalError: error,
        failedDriver: activeDriver,
      });
    } finally {
      await session.close();
    }
  };

  try {
    const { result } = await runOnce();
    return result;
  } catch (wrapped) {
    const info = wrapped as { originalError?: unknown; failedDriver?: Driver };
    const originalError = 'originalError' in info ? info.originalError : wrapped;
    const failedDriver = info.failedDriver;

    if (!isDiscoveryOrConnectionError(originalError)) {
      throw originalError;
    }

    console.warn(
      `Neo4j discovery/connection error (${getSafeTargetSummary()}); resetting driver and retrying once:`,
      originalError instanceof Error ? originalError.message : originalError
    );

    await resetNeo4jDriver(failedDriver);

    try {
      const { result } = await runOnce();
      return result;
    } catch (retryWrapped) {
      const retryInfo = retryWrapped as { originalError?: unknown };
      throw 'originalError' in retryInfo ? retryInfo.originalError : retryWrapped;
    }
  }
}

/**
 * Extracts a concise, actionable diagnostic message from a Neo4jError, including
 * any nested `error.cause` network failure (ENOTFOUND, ETIMEDOUT, ECONNREFUSED, etc.).
 */
export function formatNeo4jError(error: unknown, fallback = 'Unable to reach Neo4j'): string {
  if (!error) return fallback;

  const parts: string[] = [];
  const seen = new Set<string>();
  let curr: unknown = error;
  let depth = 0;

  while (curr && depth < 4) {
    if (curr instanceof Error) {
      const code =
        'code' in curr && typeof (curr as { code?: unknown }).code === 'string'
          ? (curr as { code: string }).code
          : null;
      const line = code && !curr.message.includes(code) ? `[${code}] ${curr.message}` : curr.message;
      if (line && !seen.has(line)) {
        seen.add(line);
        parts.push(line);
      }
      curr = 'cause' in curr ? (curr as { cause?: unknown }).cause : undefined;
    } else if (typeof curr === 'string' && !seen.has(curr)) {
      seen.add(curr);
      parts.push(curr);
      break;
    } else {
      break;
    }
    depth++;
  }

  const baseMessage = parts.length > 0 ? parts.join(' | Cause: ') : fallback;
  if (isDiscoveryOrConnectionError(error)) {
    return `${baseMessage} (${getSafeTargetSummary()} — verify AuraDB is running in console.neo4j.io, NEO4J_URI/NEO4J_DATABASE are set, and port 7687 is reachable)`;
  }
  return baseMessage;
}

export function toJsNumber(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isNaN(value) ? null : value;
  if (
    typeof value === 'object' &&
    'toNumber' in value &&
    typeof (value as { toNumber: () => number }).toNumber === 'function'
  ) {
    return (value as { toNumber: () => number }).toNumber();
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
}

export function toJsNumberOrZero(value: unknown): number {
  return toJsNumber(value) ?? 0;
}
