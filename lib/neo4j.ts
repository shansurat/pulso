import neo4j, { Driver, Session } from 'neo4j-driver';

const uri = process.env.NEO4J_URI;
const user = process.env.NEO4J_USERNAME;
const password = process.env.NEO4J_PASSWORD;
const database = process.env.NEO4J_DATABASE || undefined;

if (!uri || !user || !password) {
  console.warn('Missing Neo4j environment variables. Please check your .env.local file.');
}

const DRIVER_CONFIG = {
  connectionTimeout: 5_000,
  connectionAcquisitionTimeout: 7_000,
  maxTransactionRetryTime: 5_000,
  maxConnectionLifetime: 30 * 60 * 1000,
  connectionLivenessCheckTimeout: 5 * 60 * 1000,
};

function createNeo4jDriver(): Driver {
  return neo4j.driver(
    uri || 'neo4j://localhost',
    neo4j.auth.basic(user || 'neo4j', password || 'password'),
    DRIVER_CONFIG
  );
}

// Global variable to maintain driver instance across hot-reloads
declare global {
  var neo4jDriver: Driver | undefined;
}

let driver: Driver;

if (process.env.NODE_ENV === 'production') {
  driver = createNeo4jDriver();
} else {
  if (!global.neo4jDriver) {
    global.neo4jDriver = createNeo4jDriver();
  }
  driver = global.neo4jDriver;
}

export const isNeo4jConfigured = (): boolean => Boolean(uri && user && password);

export const getNeo4jDriver = () => driver;

export function getNeo4jSession(mode: 'READ' | 'WRITE' = 'WRITE'): Session {
  return driver.session({
    defaultAccessMode: mode === 'READ' ? neo4j.session.READ : neo4j.session.WRITE,
    ...(database ? { database } : {}),
  });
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
