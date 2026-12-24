import { z } from 'zod';
import { CONSTANTS } from '../../config/constants';

/** The rules for every password that is being set. Login must not apply them to older passwords. */
const newPassword = (label: string) =>
  z
    .string()
    .min(
      CONSTANTS.PASSWORD.MIN_LENGTH,
      `${label} must be at least ${CONSTANTS.PASSWORD.MIN_LENGTH} characters`,
    )
    .max(CONSTANTS.PASSWORD.MAX_BYTES, `${label} is too long`)
    .refine(
      (password) => Buffer.byteLength(password) <= CONSTANTS.PASSWORD.MAX_BYTES,
      `${label} is too long`,
    )
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      `${label} must contain at least one uppercase letter, one lowercase letter, and one number`,
    );

export const registerSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address').trim().toLowerCase(),
    password: newPassword('Password'),
    firstName: z.string().min(1, 'First name is required').max(50).trim(),
    lastName: z.string().min(1, 'Last name is required').max(50).trim(),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address').trim().toLowerCase(),
    password: z.string().min(1, 'Password is required'),
  }),
});

export const refreshTokenSchema = z.object({
  body: z.object({
    refreshToken: z.string().min(1, 'Refresh token is required'),
  }),
});

export const forgotPasswordSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address').trim().toLowerCase(),
  }),
});

export const resetPasswordSchema = z.object({
  body: z.object({
    token: z.string().min(1, 'Reset token is required'),
    password: newPassword('Password'),
  }),
});

export const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: newPassword('New password'),
  }),
});

export const verifyEmailSchema = z.object({
  body: z.object({
    token: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/i, 'Verification token is invalid'),
  }),
});

export const sessionIdSchema = z.object({
  params: z.object({
    id: z.string().uuid('Session ID is invalid'),
  }),
});
