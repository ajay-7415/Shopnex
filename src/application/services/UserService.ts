import { injectable, inject } from 'tsyringe';
import { IUserRepository } from '../interfaces/IUserRepository';
import { IUser, IUserAddress } from '../../domain/entities/User';
import {
  UpdateProfileDto,
  CreateAddressDto,
  UpdateAddressDto,
  AdminUserQueryDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
} from '../dtos/user.dto';
import { SessionService } from './SessionService';
import { UserRole } from '../../domain/enums/UserRole';
import { CONSTANTS } from '../../config/constants';
import { AuthorizationError, NotFoundError, ValidationError } from '../../shared/errors';
import { parsePagination, buildPaginationMeta } from '../../shared/utils/pagination';

@injectable()
export class UserService {
  constructor(
    @inject('IUserRepository') private readonly userRepository: IUserRepository,
    @inject(SessionService) private readonly sessions: Pick<SessionService, 'endAll'>,
  ) {}

  async getProfile(userId: string): Promise<IUser> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User');
    }
    return user;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<IUser> {
    const { firstName, lastName } = dto;
    const updatedUser = await this.userRepository.update(userId, {
      ...(firstName !== undefined ? { firstName } : {}),
      ...(lastName !== undefined ? { lastName } : {}),
    });
    if (!updatedUser) {
      throw new NotFoundError('User');
    }
    return updatedUser;
  }

  async deactivateAccount(userId: string): Promise<void> {
    const user = await this.userRepository.update(userId, {
      isActive: false,
      refreshToken: null,
    });
    if (!user) {
      throw new NotFoundError('User');
    }
    await this.sessions.endAll(userId, 'account_deactivated');
  }

  async getAddresses(userId: string): Promise<IUserAddress[]> {
    const user = await this.getProfile(userId);
    return user.addresses || [];
  }

  async addAddress(userId: string, dto: CreateAddressDto): Promise<IUserAddress[]> {
    if ((await this.getAddresses(userId)).length >= CONSTANTS.MAX_ADDRESSES) {
      throw new ValidationError(
        `You can save at most ${CONSTANTS.MAX_ADDRESSES} addresses. Delete one first.`,
      );
    }

    const addresses = await this.userRepository.addAddress(userId, dto);
    if (!addresses) {
      throw new NotFoundError('User');
    }
    return addresses;
  }

  async updateAddress(
    userId: string,
    addressId: string,
    dto: UpdateAddressDto,
  ): Promise<IUserAddress[]> {
    const addresses = await this.userRepository.updateAddress(userId, addressId, dto);
    if (!addresses) {
      throw new NotFoundError('Address');
    }
    return addresses;
  }

  async deleteAddress(userId: string, addressId: string): Promise<IUserAddress[]> {
    const addresses = await this.userRepository.deleteAddress(userId, addressId);
    if (!addresses) {
      throw new NotFoundError('Address');
    }
    return addresses;
  }

  async setDefaultAddress(userId: string, addressId: string): Promise<IUserAddress[]> {
    const addresses = await this.userRepository.setDefaultAddress(userId, addressId);
    if (!addresses) {
      throw new NotFoundError('Address');
    }
    return addresses;
  }

  // Admin Methods
  async listUsers(queryDto: AdminUserQueryDto) {
    const pagination = parsePagination({
      page: queryDto.page,
      limit: queryDto.limit,
      sort: queryDto.sort ? `${queryDto.sort}:${queryDto.order || 'desc'}` : undefined,
    });

    const filters = {
      role: queryDto.role,
      isActive: queryDto.isActive,
      search: queryDto.search,
    };

    const { users, total } = await this.userRepository.findWithPagination(filters, pagination);
    const meta = buildPaginationMeta(pagination.page, pagination.limit, total);

    return { users, meta };
  }

  async getUserById(id: string): Promise<IUser> {
    const user = await this.userRepository.findById(id);
    if (!user) {
      throw new NotFoundError('User');
    }
    return user;
  }

  /**
   * Only super admins may grant the super admin role or change an account that
   * already holds it. Otherwise any admin could promote themselves or lock out
   * the accounts above them.
   */
  private async assertCanManage(
    actorRole: UserRole,
    targetId: string,
    grantedRole?: UserRole,
  ): Promise<void> {
    if (actorRole === UserRole.SUPER_ADMIN) return;
    const target = await this.getUserById(targetId);
    if (target.role === UserRole.SUPER_ADMIN || grantedRole === UserRole.SUPER_ADMIN) {
      throw new AuthorizationError('Only a super admin can manage super admin accounts');
    }
  }

  async updateUserRole(id: string, dto: UpdateUserRoleDto, actorRole: UserRole): Promise<IUser> {
    await this.assertCanManage(actorRole, id, dto.role);
    const user = await this.userRepository.update(id, { role: dto.role });
    if (!user) {
      throw new NotFoundError('User');
    }
    return user;
  }

  async updateUserStatus(
    id: string,
    dto: UpdateUserStatusDto,
    actorRole: UserRole,
  ): Promise<IUser> {
    await this.assertCanManage(actorRole, id);
    const user = await this.userRepository.update(id, {
      isActive: dto.isActive,
      ...(dto.isActive === false ? { refreshToken: null } : {}),
    });
    if (!user) {
      throw new NotFoundError('User');
    }
    // Otherwise the old devices would be signed in again once the account is reactivated.
    if (dto.isActive === false) await this.sessions.endAll(id, 'account_deactivated');
    return user;
  }

  async deleteUser(id: string, actorRole: UserRole): Promise<void> {
    await this.assertCanManage(actorRole, id);
    const deleted = await this.userRepository.delete(id);
    if (!deleted) {
      throw new NotFoundError('User');
    }
  }
}
