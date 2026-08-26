import { IUser } from '../../domain/entities/User';
import { UserRole } from '../../domain/enums/UserRole';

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
  passwordResetToken?: string | null;
  passwordResetExpires?: Date | null;
  loginAttempts?: number;
  lockUntil?: Date | null;
}

export interface IUserRepository {
  findById(id: string): Promise<IUser | null>;
  findByEmail(email: string): Promise<IUser | null>;
  findByResetToken(token: string): Promise<IUser | null>;
  create(data: CreateUserData): Promise<IUser>;
  update(id: string, data: UpdateUserData): Promise<IUser | null>;
  delete(id: string): Promise<boolean>;
  incrementLoginAttempts(id: string): Promise<void>;
  resetLoginAttempts(id: string): Promise<void>;
}
