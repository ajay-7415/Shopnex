import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { OrderService } from '../../application/services/OrderService';
import { sendSuccess, sendCreated } from '../../shared/utils/apiResponse';
import { PaymentStatus } from '../../domain/enums/PaymentStatus';
import { AppError, ValidationError } from '../../shared/errors';
import { checkouts } from '../../shared/metrics/metrics';
import { renderOrderReceipt } from './orderReceipt';
import { isAdminRole } from '../../domain/enums/UserRole';

@injectable()
export class OrderController {
  constructor(@inject(OrderService) private readonly orderService: OrderService) {}

  createOrder = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const order = await this.orderService.createOrder(userId, req.body).catch((error: unknown) => {
      const isRefused = error instanceof AppError && error.statusCode < 500;
      checkouts.inc({ result: isRefused ? 'rejected' : 'failed' });
      throw error;
    });
    checkouts.inc({ result: 'placed' });
    sendCreated(res, order, 'Order placed successfully');
  };

  getUserOrders = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const result = await this.orderService.getUserOrders(userId, req.query);
    sendSuccess(res, result, 'Orders retrieved successfully');
  };

  getOrderById = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const isAdmin = isAdminRole(req.user!.role);
    const orderId = req.params.id as string;
    const order = await this.orderService.getOrderById(userId, orderId, isAdmin);
    sendSuccess(res, order, 'Order retrieved successfully');
  };

  getTracking = async (req: Request, res: Response): Promise<void> => {
    const order = await this.orderService.getOrderById(
      req.user!.id,
      req.params.id as string,
      isAdminRole(req.user!.role),
    );
    res.set('Cache-Control', 'private, no-store');
    sendSuccess(
      res,
      {
        orderNumber: order.orderNumber,
        status: order.orderStatus,
        trackingNumber: order.trackingNumber ?? null,
        statusHistory: order.statusHistory.map(({ status, changedAt }) => ({ status, changedAt })),
      },
      'Order tracking retrieved successfully',
    );
  };

  getReceipt = async (req: Request, res: Response): Promise<void> => {
    const order = await this.orderService.getOrderById(
      req.user!.id,
      req.params.id as string,
      isAdminRole(req.user!.role),
    );
    if (order.paymentStatus !== PaymentStatus.PAID) {
      throw new ValidationError('Receipts are available for paid orders');
    }
    res.set('Cache-Control', 'private, no-store').type('html').send(renderOrderReceipt(order));
  };

  cancelOrder = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const orderId = req.params.id as string;
    const order = await this.orderService.cancelOrder(userId, orderId, req.body || {});
    sendSuccess(res, order, 'Order cancelled successfully');
  };

  getAllOrdersAdmin = async (req: Request, res: Response): Promise<void> => {
    const result = await this.orderService.getAllOrdersAdmin(req.query);
    sendSuccess(res, result, 'All orders retrieved successfully');
  };

  updateOrderStatusAdmin = async (req: Request, res: Response): Promise<void> => {
    const orderId = req.params.id as string;
    const order = await this.orderService.updateOrderStatusAdmin(orderId, req.body);
    sendSuccess(res, order, 'Order status updated successfully');
  };
}
