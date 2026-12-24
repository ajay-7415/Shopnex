import { ILoginAttemptStore } from '../../application/interfaces/ILoginAttemptStore';
import { CONSTANTS } from '../../config/constants';
import { loginAttemptKeys } from './loginAttemptKeys';

const { MAX_ATTEMPTS, MAX_ATTEMPTS_ALL_NETWORKS, LOCK_MS } = CONSTANTS.LOGIN_LOCKOUT;

/** Process-local counts used by tests; same rules as the MongoDB one. */
export class InMemoryLoginAttemptStore implements ILoginAttemptStore {
  private readonly attempts = new Map<string, { count: number; expiresAt: number }>();

  async reserve(email: string, ip?: string | null): Promise<boolean> {
    const { account, network } = loginAttemptKeys(email, ip);
    return this.count(network, MAX_ATTEMPTS) && this.count(account, MAX_ATTEMPTS_ALL_NETWORKS);
  }

  async succeed(email: string, ip?: string | null): Promise<void> {
    const { account, network } = loginAttemptKeys(email, ip);
    this.attempts.delete(network);
    const total = this.attempts.get(account);
    if (total && total.count > 0) total.count--;
  }

  async clear(email: string): Promise<void> {
    const { account } = loginAttemptKeys(email);
    for (const key of this.attempts.keys()) {
      if (key.startsWith(account)) this.attempts.delete(key);
    }
  }

  private count(key: string, limit: number): boolean {
    const now = Date.now();
    const current = this.attempts.get(key);
    const running = current && current.expiresAt > now ? current : null;
    const count = (running?.count ?? 0) + 1;
    const expiresAt = running && count !== limit ? running.expiresAt : now + LOCK_MS;
    this.attempts.set(key, { count, expiresAt });
    return count <= limit;
  }
}
