import { createHash, timingSafeEqual } from 'node:crypto';

export interface AuthVerificationResult {
  authorized: boolean;
  status: 200 | 401 | 500;
  error?: string;
}

function constantTimeMatch(candidate: string, expected: string): boolean {
  const candidateDigest = createHash('sha256').update(candidate).digest();
  const expectedDigest = createHash('sha256').update(expected).digest();
  return timingSafeEqual(candidateDigest, expectedDigest);
}

/**
 * Verifies a request against one or more configured secret environment variables
 * using Bearer auth (and optionally `x-webhook-secret`). Fails closed if no secret is set.
 */
export function verifyApiSecret(
  request: Request,
  secretEnvNames: string[],
  options: { allowWebhookHeader?: boolean } = {}
): AuthVerificationResult {
  const configuredSecrets = secretEnvNames
    .map((name) => process.env[name])
    .filter((value): value is string => Boolean(value && value.trim().length > 0));

  if (configuredSecrets.length === 0) {
    return {
      authorized: false,
      status: 500,
      error: `Missing required authentication secret (${secretEnvNames.join(' or ')})`,
    };
  }

  const authHeader = request.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : null;

  const webhookHeaderToken = options.allowWebhookHeader
    ? request.headers.get('x-webhook-secret')?.trim() || null
    : null;

  const candidate = bearerToken || webhookHeaderToken;
  if (!candidate) {
    return { authorized: false, status: 401, error: 'Unauthorized' };
  }

  const isMatch = configuredSecrets.some((secret) => constantTimeMatch(candidate, secret));
  if (!isMatch) {
    return { authorized: false, status: 401, error: 'Unauthorized' };
  }

  return { authorized: true, status: 200 };
}
