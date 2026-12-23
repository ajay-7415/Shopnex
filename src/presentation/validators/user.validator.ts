import { z } from 'zod';
import { UserRole } from '../../domain/enums/UserRole';

export const updateProfileSchema = z.object({
  body: z.object({
    firstName: z.string().min(1, 'First name cannot be empty').max(50).trim().optional(),
    lastName: z.string().min(1, 'Last name cannot be empty').max(50).trim().optional(),
  }),
});

export const createAddressSchema = z.object({
  body: z.object({
    street: z.string().min(1, 'Street is required').max(150).trim(),
    city: z.string().min(1, 'City is required').max(100).trim(),
    state: z.string().min(1, 'State is required').max(100).trim(),
    postalCode: z.string().min(1, 'Postal code is required').max(20).trim(),
    country: z.string().min(1, 'Country is required').max(100).trim(),
    isDefault: z.boolean().optional(),
  }),
});

export const updateAddressSchema = z.object({
  params: z.object({
    addressId: z.string().min(1, 'Address ID is required'),
  }),
  body: z.object({
    street: z.string().min(1).max(150).trim().optional(),
    city: z.string().min(1).max(100).trim().optional(),
    state: z.string().min(1).max(100).trim().optional(),
    postalCode: z.string().min(1).max(20).trim().optional(),
    country: z.string().min(1).max(100).trim().optional(),
    isDefault: z.boolean().optional(),
  }),
});

export const addressIdParamSchema = z.object({
  params: z.object({
    addressId: z.string().min(1, 'Address ID is required'),
  }),
});

export const userIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'User ID is required'),
  }),
});

export const adminUserQuerySchema = z.object({
  query: z.object({
    page: z.string().regex(/^\d+$/).transform(Number).optional(),
    limit: z.string().regex(/^\d+$/).transform(Number).optional(),
    role: z.nativeEnum(UserRole).optional(),
    isActive: z
      .string()
      .transform((val) => val === 'true')
      .optional(),
    search: z.string().trim().max(100).optional(),
    // Only shown fields: ordering by a hidden one, such as the password hash, would reveal it.
    sort: z
      .enum(['createdAt', 'updatedAt', 'email', 'firstName', 'lastName', 'role', 'isActive'])
      .optional(),
    order: z.enum(['asc', 'desc']).optional(),
  }),
});

export const updateUserRoleSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'User ID is required'),
  }),
  body: z.object({
    role: z.nativeEnum(UserRole),
  }),
});

export const updateUserStatusSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'User ID is required'),
  }),
  body: z.object({
    isActive: z.boolean(),
  }),
});
