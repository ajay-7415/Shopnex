export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface OrderEmailItem {
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface OrderEmailData {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  items: OrderEmailItem[];
  subtotal: number;
  tax: number;
  shippingFee: number;
  discountAmount: number;
  totalAmount: number;
  shippingAddress: {
    street: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
}

export interface ReturnEmailData {
  customerEmail: string;
  customerName: string;
  returnNumber: string;
  orderNumber: string;
  status: string;
  refundAmount: number;
  note: string | null;
}

export interface IEmailService {
  sendEmail(options: SendEmailOptions): Promise<boolean>;
  sendWelcomeEmail(email: string, name: string): Promise<boolean>;
  sendOrderConfirmation(data: OrderEmailData): Promise<boolean>;
  sendOrderStatusUpdate(
    email: string,
    name: string,
    orderNumber: string,
    newStatus: string,
  ): Promise<boolean>;
  sendPasswordReset(email: string, resetToken: string): Promise<boolean>;
  sendEmailVerification(email: string, name: string, verificationToken: string): Promise<boolean>;
  sendReturnStatusUpdate(data: ReturnEmailData): Promise<boolean>;
}
