import { IUser, IUserAddress } from '../../domain/entities/User';
import { UserRole } from '../../domain/enums/UserRole';
import { PaginationQuery } from '../../shared/utils/pagination';

export interface CreateUserData {
  email: string;
  password?: string;
  firstName: string;
  lastName: string;
  role?: UserRole;
  isEmailVerified?: boolean;
}

export interface UpdateUserData {
  firstName?: string;
  lastName?: string;
  password?: string;
  role?: UserRole;
  isActive?: boolean;
  isEmailVerified?: boolean;
  refreshToken?: string | null;
  refreshTokenFamily?: string | null;
  passwordResetToken?: string | null;
  passwordResetExpires?: Date | null;
  emailVerificationToken?: string | null;
  emailVerificationExpires?: Date | null;
  loginAttempts?: number;
  lockUntil?: Date | null;
}

export interface UserQueryFilters {
  role?: UserRole;
  isActive?: boolean;
  search?: string;
}

export interface PaginatedUsersResult {
  users: IUser[];
  total: number;
}

/** Fields left out of a user record unless they are asked for. */
export type UserCredential = 'password' | 'passwordChangedAt';

export interface IUserRepository {
  findById(id: string, credential?: UserCredential): Promise<IUser | null>;
  findByEmail(email: string): Promise<IUser | null>;
  findByResetToken(token: string): Promise<IUser | null>;
  /** Finds the user holding this (hashed) verification token while it is still valid. */
  findByEmailVerificationToken(token: string): Promise<IUser | null>;
  findWithPagination(
    filters: UserQueryFilters,
    pagination: PaginationQuery,
  ): Promise<PaginatedUsersResult>;
  create(data: CreateUserData): Promise<IUser>;
  update(id: string, data: UpdateUserData): Promise<IUser | null>;
  delete(id: string): Promise<boolean>;
  /** Clears the stored refresh token only if it is still this one. Returns whether it was. */
  consumeRefreshToken(id: string, token: string): Promise<boolean>;
  addAddress(userId: string, address: Omit<IUserAddress, 'id'>): Promise<IUserAddress[] | null>;
  updateAddress(
    userId: string,
    addressId: string,
    address: Partial<IUserAddress>,
  ): Promise<IUserAddress[] | null>;
  deleteAddress(userId: string, addressId: string): Promise<IUserAddress[] | null>;
  setDefaultAddress(userId: string, addressId: string): Promise<IUserAddress[] | null>;
  incrementLoginAttempts(id: string): Promise<void>;
  resetLoginAttempts(id: string): Promise<void>;
}
