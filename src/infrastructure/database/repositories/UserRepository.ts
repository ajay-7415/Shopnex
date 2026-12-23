import { literalSearch } from '../../../shared/utils/literalSearch';
import { injectable } from 'tsyringe';
import mongoose from 'mongoose';
import {
  IUserRepository,
  CreateUserData,
  RefreshTokenRotation,
  UpdateUserData,
  UserCredential,
  UserQueryFilters,
  PaginatedUsersResult,
} from '../../../application/interfaces/IUserRepository';
import { IUser, IUserAddress } from '../../../domain/entities/User';
import { UserModel, IUserDocument } from '../models/UserModel';
import { CONSTANTS } from '../../../config/constants';
import { PaginationQuery } from '../../../shared/utils/pagination';

@injectable()
export class UserRepository implements IUserRepository {
  private toEntity(doc: IUserDocument): IUser {
    const json = doc.toJSON() as unknown as IUser;
    json.id = doc._id.toString();
    if (doc.addresses && Array.isArray(doc.addresses)) {
      json.addresses = doc.addresses.map((addr: any) => ({
        id: addr._id ? addr._id.toString() : addr.id,
        street: addr.street,
        city: addr.city,
        state: addr.state,
        postalCode: addr.postalCode,
        country: addr.country,
        isDefault: !!addr.isDefault,
      }));
    }
    return json;
  }

  async findById(id: string, credential?: UserCredential): Promise<IUser | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const query = UserModel.findById(id);
    const fields =
      credential === 'refreshToken'
        ? '+refreshToken +refreshTokenFamily +previousRefreshToken +refreshTokenRotatedAt'
        : `+${credential}`;
    const user = await (credential ? query.select(fields) : query);
    if (!user) return null;
    const entity = this.toEntity(user);
    if (credential === 'password') entity.password = user.password;
    if (credential === 'passwordChangedAt') entity.passwordChangedAt = user.passwordChangedAt;
    if (credential === 'refreshToken') {
      entity.refreshToken = user.refreshToken;
      entity.refreshTokenFamily = user.refreshTokenFamily;
      entity.previousRefreshToken = user.previousRefreshToken;
      entity.refreshTokenRotatedAt = user.refreshTokenRotatedAt;
    }
    return entity;
  }

  async rotateRefreshToken(
    id: string,
    current: string,
    next: RefreshTokenRotation,
  ): Promise<boolean> {
    const result = await UserModel.updateOne(
      { _id: id, refreshToken: current, isActive: true },
      { $set: next },
    );
    return result.modifiedCount === 1;
  }

  async revokeRefreshTokenFamily(id: string, family: string): Promise<void> {
    await UserModel.updateOne(
      { _id: id, refreshTokenFamily: family },
      { $set: { refreshToken: null, refreshTokenFamily: null } },
    );
  }

  async findByEmail(email: string): Promise<IUser | null> {
    const user = await UserModel.findOne({ email: email.toLowerCase() }).select('+password');
    return user ? { ...this.toEntity(user), password: user.password } : null;
  }

  async findByResetToken(token: string): Promise<IUser | null> {
    const user = await UserModel.findOne({
      passwordResetToken: token,
      passwordResetExpires: { $gt: new Date() },
    });
    return user ? this.toEntity(user) : null;
  }

  async findWithPagination(
    filters: UserQueryFilters,
    pagination: PaginationQuery,
  ): Promise<PaginatedUsersResult> {
    const query: Record<string, any> = {};

    if (filters.role) {
      query.role = filters.role;
    }

    if (typeof filters.isActive === 'boolean') {
      query.isActive = filters.isActive;
    }

    if (filters.search) {
      const searchRegex = literalSearch(filters.search);
      query.$or = [{ email: searchRegex }, { firstName: searchRegex }, { lastName: searchRegex }];
    }

    const [docs, total] = await Promise.all([
      UserModel.find(query).sort(pagination.sort).skip(pagination.skip).limit(pagination.limit),
      UserModel.countDocuments(query),
    ]);

    return {
      users: docs.map((doc) => this.toEntity(doc)),
      total,
    };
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

  async addAddress(
    userId: string,
    address: Omit<IUserAddress, 'id'>,
  ): Promise<IUserAddress[] | null> {
    const user = await UserModel.findById(userId);
    if (!user) return null;

    if (address.isDefault) {
      user.addresses.forEach((addr: any) => {
        addr.isDefault = false;
      });
    } else if (user.addresses.length === 0) {
      address.isDefault = true;
    }

    user.addresses.push(address as any);
    await user.save();

    return this.toEntity(user).addresses || [];
  }

  async updateAddress(
    userId: string,
    addressId: string,
    addressData: Partial<IUserAddress>,
  ): Promise<IUserAddress[] | null> {
    const user = await UserModel.findById(userId);
    if (!user) return null;

    const addresses = user.addresses as any[];
    const address = addresses.find((a) => (a._id ? a._id.toString() : a.id) === addressId);
    if (!address) return null;

    if (addressData.isDefault) {
      addresses.forEach((addr) => {
        addr.isDefault = false;
      });
    }

    Object.assign(address, addressData);
    await user.save();

    return this.toEntity(user).addresses || [];
  }

  async deleteAddress(userId: string, addressId: string): Promise<IUserAddress[] | null> {
    const user = await UserModel.findById(userId);
    if (!user) return null;

    const addresses = user.addresses as any[];
    const index = addresses.findIndex((a) => (a._id ? a._id.toString() : a.id) === addressId);
    if (index === -1) return null;

    const wasDefault = addresses[index].isDefault;
    addresses.splice(index, 1);

    if (wasDefault && addresses.length > 0) {
      addresses[0].isDefault = true;
    }

    await user.save();
    return this.toEntity(user).addresses || [];
  }

  async setDefaultAddress(userId: string, addressId: string): Promise<IUserAddress[] | null> {
    const user = await UserModel.findById(userId);
    if (!user) return null;

    const addresses = user.addresses as any[];
    const address = addresses.find((a) => (a._id ? a._id.toString() : a.id) === addressId);
    if (!address) return null;

    addresses.forEach((addr) => {
      addr.isDefault = (addr._id ? addr._id.toString() : addr.id) === addressId;
    });

    await user.save();
    return this.toEntity(user).addresses || [];
  }

  async incrementLoginAttempts(id: string): Promise<void> {
    const now = new Date();
    const { MAX_ATTEMPTS, LOCK_MS } = CONSTANTS.LOGIN_LOCKOUT;
    const lockExpired = { $lte: [{ $ifNull: ['$lockUntil', now] }, now] };
    const hadLock = { $gt: ['$lockUntil', null] };

    // One atomic update, so parallel guesses cannot overwrite each other's count.
    // An expired lock starts a fresh count instead of locking on the next typo.
    await UserModel.updateOne(
      { _id: id },
      [
        {
          $set: {
            loginAttempts: {
              $cond: [
                { $and: [hadLock, lockExpired] },
                1,
                { $add: [{ $ifNull: ['$loginAttempts', 0] }, 1] },
              ],
            },
            lockUntil: { $cond: [lockExpired, null, '$lockUntil'] },
          },
        },
        {
          $set: {
            lockUntil: {
              $cond: [
                { $gte: ['$loginAttempts', MAX_ATTEMPTS] },
                { $ifNull: ['$lockUntil', new Date(now.getTime() + LOCK_MS)] },
                '$lockUntil',
              ],
            },
          },
        },
      ],
      { updatePipeline: true },
    );
  }

  async resetLoginAttempts(id: string): Promise<void> {
    await UserModel.findByIdAndUpdate(id, {
      $set: { loginAttempts: 0 },
      $unset: { lockUntil: 1 },
    });
  }
}
