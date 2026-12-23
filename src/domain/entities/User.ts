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
  /** SHA-256 hash of the current refresh token. */
  refreshToken?: string | null;
  /** Identifies the login that the current refresh token descends from. */
  refreshTokenFamily?: string | null;
  /** Hash of the token that `refreshToken` replaced, and when. */
  previousRefreshToken?: string | null;
  refreshTokenRotatedAt?: Date | null;
  passwordResetToken?: string | null;
  passwordResetExpires?: Date | null;
  loginAttempts?: number;
  lockUntil?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
