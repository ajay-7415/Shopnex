import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { CouponService } from '../../application/services/CouponService';
import {
  sendSuccess,
  sendCreated,
  sendNoContent,
  sendPaginatedSuccess,
} from '../../shared/utils/apiResponse';

@injectable()
export class CouponController {
  constructor(@inject(CouponService) private readonly couponService: CouponService) {}

  createCoupon = async (req: Request, res: Response): Promise<void> => {
    const coupon = await this.couponService.createCoupon(req.body);
    sendCreated(res, coupon, 'Coupon created successfully');
  };

  getCouponById = async (req: Request, res: Response): Promise<void> => {
    const id = req.params.id as string;
    const coupon = await this.couponService.getCouponById(id);
    sendSuccess(res, coupon, 'Coupon retrieved successfully');
  };

  getCouponByCode = async (req: Request, res: Response): Promise<void> => {
    const code = req.params.code as string;
    const coupon = await this.couponService.getCouponByCode(code);
    sendSuccess(res, coupon, 'Coupon retrieved successfully');
  };

  listCoupons = async (req: Request, res: Response): Promise<void> => {
    const { page, limit, isActive, search, discountType } = req.query;
    const result = await this.couponService.listCoupons({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
      search: search as string | undefined,
      discountType: discountType as string | undefined,
    });
    sendPaginatedSuccess(
      res,
      result.coupons,
      {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      },
      'Coupons retrieved successfully',
    );
  };

  updateCoupon = async (req: Request, res: Response): Promise<void> => {
    const id = req.params.id as string;
    const coupon = await this.couponService.updateCoupon(id, req.body);
    sendSuccess(res, coupon, 'Coupon updated successfully');
  };

  deleteCoupon = async (req: Request, res: Response): Promise<void> => {
    const id = req.params.id as string;
    await this.couponService.deleteCoupon(id);
    sendNoContent(res);
  };

  validateCoupon = async (req: Request, res: Response): Promise<void> => {
    const result = await this.couponService.validateCoupon(req.body, req.user?.id);
    sendSuccess(res, result, 'Coupon validated successfully');
  };
}
