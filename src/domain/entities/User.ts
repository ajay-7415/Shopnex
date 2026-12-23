import { UserRole } from '../enums/UserRole';

export interface IUserAddress {
  id?: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault?: boolean;
}

export interface IUser {
  id: string;
  email: string;
  password?: string;
  passwordChangedAt?: Date | null;
  firstName: string;
  lastName: string;
  role: UserRole;
  isEmailVerified: boolean;
  isActive: boolean;
  addresses?: IUserAddress[];
  /** Refresh token issued before device sessions existed; it is accepted once. */
  refreshToken?: string | null;
  passwordResetToken?: string | null;
  passwordResetExpires?: Date | null;
  loginAttempts?: number;
  lockUntil?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
