import { UserRole } from '../../domain/enums/UserRole';

export interface UpdateProfileDto {
  firstName?: string;
  lastName?: string;
}

export interface CreateAddressDto {
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault?: boolean;
}

export interface UpdateAddressDto {
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  isDefault?: boolean;
}

export interface AdminUserQueryDto {
  page?: number;
  limit?: number;
  role?: UserRole;
  isActive?: boolean;
  search?: string;
  sort?: string;
  order?: 'asc' | 'desc';
}

export interface UpdateUserRoleDto {
  role: UserRole;
}

export interface UpdateUserStatusDto {
  isActive: boolean;
}
