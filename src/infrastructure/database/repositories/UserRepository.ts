import { injectable } from 'tsyringe';
import { IUserRepository, CreateUserData, UpdateUserData } from '../../../application/interfaces/IUserRepository';
import { IUser } from '../../../domain/entities/User';
import { UserModel, IUserDocument } from '../models/UserModel';

@injectable()
export class UserRepository implements IUserRepository {
  private toEntity(doc: IUserDocument): IUser {
    const json = doc.toJSON() as unknown as IUser;
    // ensure id is present
    json.id = doc._id.toString();
    return json;
  }

  async findById(id: string): Promise<IUser | null> {
    const user = await UserModel.findById(id).select('+password +refreshToken +passwordResetToken +passwordResetExpires');
    return user ? this.toEntity(user) : null;
  }

  async findByEmail(email: string): Promise<IUser | null> {
    const user = await UserModel.findOne({ email: email.toLowerCase() }).select('+password +refreshToken +passwordResetToken +passwordResetExpires');
    return user ? this.toEntity(user) : null;
  }

  async findByResetToken(token: string): Promise<IUser | null> {
    const user = await UserModel.findOne({
      passwordResetToken: token,
      passwordResetExpires: { $gt: new Date() },
    }).select('+password +passwordResetToken +passwordResetExpires');
    return user ? this.toEntity(user) : null;
  }

  async create(data: CreateUserData): Promise<IUser> {
    const user = await UserModel.create(data);
    return this.toEntity(user);
  }

  async update(id: string, data: UpdateUserData): Promise<IUser | null> {
    const user = await UserModel.findById(id);
    if (!user) return null;

    Object.assign(user, data);
    await user.save();
    return this.toEntity(user);
  }

  async delete(id: string): Promise<boolean> {
    const result = await UserModel.findByIdAndDelete(id);
    return !!result;
  }

  async incrementLoginAttempts(id: string): Promise<void> {
    const maxAttempts = 5;
    const lockTimeMs = 15 * 60 * 1000; // 15 minutes lock

    const user = await UserModel.findById(id);
    if (!user) return;

    user.loginAttempts = (user.loginAttempts || 0) + 1;
    if (user.loginAttempts >= maxAttempts && !user.isLocked()) {
      user.lockUntil = new Date(Date.now() + lockTimeMs);
    }
    await user.save();
  }

  async resetLoginAttempts(id: string): Promise<void> {
    await UserModel.findByIdAndUpdate(id, {
      $set: { loginAttempts: 0 },
      $unset: { lockUntil: 1 },
    });
  }
}
