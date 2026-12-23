import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { UserService } from '../../application/services/UserService';
import {
  sendSuccess,
  sendCreated,
  sendNoContent,
  sendPaginatedSuccess,
} from '../../shared/utils/apiResponse';
import { AuthenticationError } from '../../shared/errors';

@injectable()
export class UserController {
  constructor(@inject(UserService) private readonly userService: UserService) {}

  // ─── Self Profile ─────────────────────────────────────────────────────────────
  getMe = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw new AuthenticationError();
    const profile = await this.userService.getProfile(req.user.id);
    sendSuccess(res, profile, 'User profile retrieved successfully');
  };

  updateMe = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw new AuthenticationError();
    const updated = await this.userService.updateProfile(req.user.id, req.body);
    sendSuccess(res, updated, 'User profile updated successfully');
  };

  deactivateMe = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw new AuthenticationError();
    await this.userService.deactivateAccount(req.user.id);
    sendSuccess(res, null, 'Account deactivated successfully');
  };

  // ─── Addresses ────────────────────────────────────────────────────────────────
  getAddresses = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw new AuthenticationError();
    const addresses = await this.userService.getAddresses(req.user.id);
    sendSuccess(res, addresses, 'Addresses retrieved successfully');
  };

  addAddress = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw new AuthenticationError();
    const addresses = await this.userService.addAddress(req.user.id, req.body);
    sendCreated(res, addresses, 'Address added successfully');
  };

  updateAddress = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw new AuthenticationError();
    const addressId = req.params.addressId as string;
    const addresses = await this.userService.updateAddress(req.user.id, addressId, req.body);
    sendSuccess(res, addresses, 'Address updated successfully');
  };

  deleteAddress = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw new AuthenticationError();
    const addressId = req.params.addressId as string;
    const addresses = await this.userService.deleteAddress(req.user.id, addressId);
    sendSuccess(res, addresses, 'Address removed successfully');
  };

  setDefaultAddress = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw new AuthenticationError();
    const addressId = req.params.addressId as string;
    const addresses = await this.userService.setDefaultAddress(req.user.id, addressId);
    sendSuccess(res, addresses, 'Default address set successfully');
  };

  // ─── Admin User Management ────────────────────────────────────────────────────
  listUsers = async (req: Request, res: Response): Promise<void> => {
    const { users, meta } = await this.userService.listUsers(req.query as any);
    sendPaginatedSuccess(res, users, meta, 'Users retrieved successfully');
  };

  getUserById = async (req: Request, res: Response): Promise<void> => {
    const userId = req.params.id as string;
    const user = await this.userService.getUserById(userId);
    sendSuccess(res, user, 'User details retrieved successfully');
  };

  updateUserRole = async (req: Request, res: Response): Promise<void> => {
    const userId = req.params.id as string;
    const user = await this.userService.updateUserRole(userId, req.body, req.user!.role);
    sendSuccess(res, user, 'User role updated successfully');
  };

  updateUserStatus = async (req: Request, res: Response): Promise<void> => {
    const userId = req.params.id as string;
    const user = await this.userService.updateUserStatus(userId, req.body, req.user!.role);
    sendSuccess(res, user, 'User status updated successfully');
  };

  deleteUser = async (req: Request, res: Response): Promise<void> => {
    const userId = req.params.id as string;
    await this.userService.deleteUser(userId, req.user!.role);
    sendNoContent(res);
  };
}
