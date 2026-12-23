import { createHash } from 'node:crypto';
import { ipKeyGenerator } from 'express-rate-limit';

/**
 * The two names an attempt is counted under. Emails are hashed, because people also try addresses
 * that are not customers. IPv6 clients count as one network per subnet, as in the rate limits.
 */
export function loginAttemptKeys(email: string, ip?: string | null) {
  const account = createHash('sha256').update(email).digest('hex');
  return { account, network: `${account}:${ipKeyGenerator(ip ?? 'unknown')}` };
}
