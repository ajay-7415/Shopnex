import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { PaymentService } from '../../application/services/PaymentService';
import { ValidationError } from '../../shared/errors';
import { sendSuccess, sendCreated } from '../../shared/utils/apiResponse';

@injectable()
export class PaymentController {
  constructor(@inject(PaymentService) private readonly paymentService: PaymentService) {}

  createCheckoutSession = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const userEmail = req.user!.email;
    const result = await this.paymentService.createCheckoutSession(userId, userEmail, req.body);
    sendCreated(res, result, 'Checkout session created successfully');
  };

  handleWebhook = async (req: Request, res: Response): Promise<void> => {
    const signature = req.get('stripe-signature');
    if (!signature || !Buffer.isBuffer(req.body)) {
      throw new ValidationError('Stripe webhook requires a signature and a raw JSON body');
    }
    const result = await this.paymentService.handleSignedWebhook(req.body, signature);
    sendSuccess(res, result, 'Webhook processed successfully');
  };

  processRefund = async (req: Request, res: Response): Promise<void> => {
    const paymentId = req.params.id as string;
    const result = await this.paymentService.processRefund(
      paymentId,
      req.body,
      req.get('Idempotency-Key'),
    );
    sendSuccess(res, result, 'Refund processed successfully');
  };

  getPaymentById = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const role = req.user!.role;
    const paymentId = req.params.id as string;
    const result = await this.paymentService.getPaymentById(paymentId, userId, role);
    sendSuccess(res, result, 'Payment details retrieved successfully');
  };

  getPaymentByOrderId = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const role = req.user!.role;
    const orderId = req.params.orderId as string;
    const result = await this.paymentService.getPaymentByOrderId(orderId, userId, role);
    sendSuccess(res, result, 'Order payment details retrieved successfully');
  };
}
