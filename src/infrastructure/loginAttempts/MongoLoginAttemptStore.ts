import mongoose, { Schema } from 'mongoose';
import { injectable } from 'tsyringe';
import { ILoginAttemptStore } from '../../application/interfaces/ILoginAttemptStore';
import { CONSTANTS } from '../../config/constants';
import { loginAttemptKeys } from './loginAttemptKeys';

const { MAX_ATTEMPTS, MAX_ATTEMPTS_ALL_NETWORKS, LOCK_MS } = CONSTANTS.LOGIN_LOCKOUT;

interface ILoginAttemptDocument {
  _id: string;
  count: number;
  expiresAt: Date;
}

const LoginAttemptSchema = new Schema<ILoginAttemptDocument>({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
});

LoginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const LoginAttemptModel = mongoose.model<ILoginAttemptDocument>(
  'LoginAttempt',
  LoginAttemptSchema,
);

@injectable()
export class MongoLoginAttemptStore implements ILoginAttemptStore {
  async reserve(email: string, ip?: string | null): Promise<boolean> {
    const { account, network } = loginAttemptKeys(email, ip);
    // A refused network does not count for the account, so one network alone cannot pause it.
    return (
      (await this.count(network, MAX_ATTEMPTS)) &&
      (await this.count(account, MAX_ATTEMPTS_ALL_NETWORKS))
    );
  }

  async succeed(email: string, ip?: string | null): Promise<void> {
    const { account, network } = loginAttemptKeys(email, ip);
    await Promise.all([
      LoginAttemptModel.deleteOne({ _id: network }),
      LoginAttemptModel.updateOne({ _id: account, count: { $gt: 0 } }, { $inc: { count: -1 } }),
    ]);
  }

  async clear(email: string): Promise<void> {
    const { account } = loginAttemptKeys(email);
    await LoginAttemptModel.deleteMany({ _id: new RegExp(`^${account}`) });
  }

  /** One atomic update, so parallel attempts each get their own number. */
  private async count(key: string, limit: number): Promise<boolean> {
    const isRunning = { $gt: ['$expiresAt', '$$NOW'] };
    const next = { $add: ['$count', 1] };
    const attempt = await LoginAttemptModel.findOneAndUpdate(
      { _id: key },
      [
        {
          $set: {
            count: { $cond: [isRunning, next, 1] },
            // The attempt that uses up the limit starts the full pause. Later ones do not extend it.
            expiresAt: {
              $cond: [
                { $and: [isRunning, { $ne: [next, limit] }] },
                '$expiresAt',
                { $add: ['$$NOW', LOCK_MS] },
              ],
            },
          },
        },
      ],
      { upsert: true, returnDocument: 'after', updatePipeline: true },
    ).lean();
    return attempt !== null && attempt.count <= limit;
  }
}
