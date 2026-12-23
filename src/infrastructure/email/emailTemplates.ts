import { frontendUrl } from '../../config/frontendUrl';
import { OrderEmailData } from '../../application/interfaces/IEmailService';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapes HTML special characters in user-controlled values before they are
 * interpolated into transactional email templates.
 */
export const escapeHtml = (value: string | number): string =>
  String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

const emailWrapper = (title: string, content: string) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f5f7; margin: 0; padding: 20px; color: #172b4d; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05); }
    .header { background: #0052cc; color: #ffffff; padding: 24px; text-align: center; }
    .header h1 { margin: 0; font-size: 24px; font-weight: 700; }
    .body { padding: 32px 24px; line-height: 1.6; }
    .button { display: inline-block; background: #0052cc; color: #ffffff !important; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: 600; margin-top: 20px; }
    .table { width: 100%; border-collapse: collapse; margin-top: 16px; margin-bottom: 16px; }
    .table th, .table td { padding: 12px; border-bottom: 1px solid #ebecf0; text-align: left; }
    .table th { background: #fafbfc; font-size: 13px; text-transform: uppercase; color: #5e6c84; }
    .summary-row td { font-weight: 600; }
    .footer { background: #fafbfc; padding: 20px; text-align: center; font-size: 12px; color: #6b778c; border-top: 1px solid #ebecf0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Shopnex Store</h1>
    </div>
    <div class="body">
      ${content}
    </div>
    <div class="footer">
      <p>&copy; ${new Date().getFullYear()} Shopnex Inc. All rights reserved.</p>
    </div>
  </div>
</body>
</html>
`;

export const renderWelcomeTemplate = (name: string): string => {
  return emailWrapper(
    'Welcome to Shopnex',
    `
    <h2>Welcome aboard, ${escapeHtml(name)}!</h2>
    <p>We are delighted to have you join our marketplace community. You can now browse thousands of curated products, curate your wishlist, and enjoy seamless one-click checkouts.</p>
    <p><a href="${frontendUrl('/')}" class="button">Explore Products</a></p>
    <p>If you have any questions, our support team is available 24/7.</p>
  `,
  );
};

export const renderOrderConfirmationTemplate = (data: OrderEmailData): string => {
  const itemRows = data.items
    .map(
      (item) => `
    <tr>
      <td>${escapeHtml(item.productName)}</td>
      <td style="text-align:center">${escapeHtml(item.quantity)}</td>
      <td style="text-align:right">$${item.unitPrice.toFixed(2)}</td>
      <td style="text-align:right">$${item.total.toFixed(2)}</td>
    </tr>
  `,
    )
    .join('');

  return emailWrapper(
    `Order Confirmation #${escapeHtml(data.orderNumber)}`,
    `
    <h2>Thank you for your order, ${escapeHtml(data.customerName)}!</h2>
    <p>Your order <strong>#${escapeHtml(data.orderNumber)}</strong> has been confirmed and is being prepared for fulfillment.</p>
    
    <table class="table">
      <thead>
        <tr>
          <th>Item</th>
          <th style="text-align:center">Qty</th>
          <th style="text-align:right">Price</th>
          <th style="text-align:right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${itemRows}
        <tr>
          <td colspan="3" style="text-align:right">Subtotal:</td>
          <td style="text-align:right">$${data.subtotal.toFixed(2)}</td>
        </tr>
        <tr>
          <td colspan="3" style="text-align:right">Tax:</td>
          <td style="text-align:right">$${data.tax.toFixed(2)}</td>
        </tr>
        <tr>
          <td colspan="3" style="text-align:right">Shipping:</td>
          <td style="text-align:right">$${data.shippingFee.toFixed(2)}</td>
        </tr>
        ${
          data.discountAmount > 0
            ? `<tr>
                 <td colspan="3" style="text-align:right;color:#00875a">Discount:</td>
                 <td style="text-align:right;color:#00875a">-$${data.discountAmount.toFixed(2)}</td>
               </tr>`
            : ''
        }
        <tr class="summary-row">
          <td colspan="3" style="text-align:right;font-size:16px">Total:</td>
          <td style="text-align:right;font-size:16px;color:#0052cc">$${data.totalAmount.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>

    <div style="background:#f4f5f7;padding:16px;border-radius:6px;margin-top:16px;">
      <h4 style="margin:0 0 8px 0;">Shipping Address:</h4>
      <p style="margin:0;font-size:14px;color:#42526e;">
        ${escapeHtml(data.shippingAddress.street)}<br/>
        ${escapeHtml(data.shippingAddress.city)}, ${escapeHtml(data.shippingAddress.state)} ${escapeHtml(data.shippingAddress.postalCode)}<br/>
        ${escapeHtml(data.shippingAddress.country)}
      </p>
    </div>
  `,
  );
};

export const renderOrderStatusTemplate = (
  name: string,
  orderNumber: string,
  status: string,
): string => {
  return emailWrapper(
    `Order #${escapeHtml(orderNumber)} Update`,
    `
    <h2>Order Status Updated</h2>
    <p>Hello ${escapeHtml(name)},</p>
    <p>The status of your order <strong>#${escapeHtml(orderNumber)}</strong> has changed to:</p>
    <div style="padding:12px 20px;background:#e3fcef;color:#006644;font-size:16px;font-weight:700;display:inline-block;border-radius:4px;margin:12px 0;">
      ${escapeHtml(status.toUpperCase())}
    </div>
    <p>You can track real-time delivery status in your order dashboard.</p>
    <p><a href="${frontendUrl(`/orders/${encodeURIComponent(orderNumber)}`)}" class="button">View Order</a></p>
  `,
  );
};

export const renderPasswordResetTemplate = (resetUrl: string): string => {
  return emailWrapper(
    'Password Reset Request',
    `
    <h2>Reset Your Password</h2>
    <p>We received a request to reset the password for your Shopnex account. Click the button below to choose a new password:</p>
    <p><a href="${escapeHtml(resetUrl)}" class="button">Reset Password</a></p>
    <p style="font-size:13px;color:#6b778c;margin-top:20px;">If you did not make this request, you can safely ignore this email. This link will expire in 1 hour.</p>
  `,
  );
};

export const renderEmailVerificationTemplate = (name: string, verifyUrl: string): string => {
  return emailWrapper(
    'Confirm your email address',
    `
    <h2>Confirm your email, ${escapeHtml(name)}</h2>
    <p>Please confirm that this is your email address so we can send you order updates and keep your account secure.</p>
    <p><a href="${escapeHtml(verifyUrl)}" class="button">Confirm email</a></p>
    <p style="font-size:13px;color:#6b778c;margin-top:20px;">This link expires in 24 hours. If you did not create a Shopnex account, you can ignore this email.</p>
  `,
  );
};

const RETURN_STATUS_MESSAGES: Record<string, string> = {
  REQUESTED: 'We have your return request and will review it shortly.',
  APPROVED: 'Your return is approved. Please send the items back to us.',
  REJECTED: 'We could not accept this return.',
  RECEIVED: 'The returned items have arrived and are being checked.',
  REFUNDED: 'Your refund has been issued.',
  CANCELLED: 'Your return request was cancelled.',
};

export const renderReturnStatusTemplate = (data: {
  customerName: string;
  returnNumber: string;
  orderNumber: string;
  status: string;
  refundAmount: number;
  note: string | null;
}): string => {
  const message = RETURN_STATUS_MESSAGES[data.status] ?? `Your return is now ${data.status}.`;
  const note = data.note
    ? `<p><strong>Note from our team:</strong> ${escapeHtml(data.note)}</p>`
    : '';
  return emailWrapper(
    `Return ${data.returnNumber}`,
    `
    <h2>Hi ${escapeHtml(data.customerName)},</h2>
    <p>${escapeHtml(message)}</p>
    <p><strong>Return:</strong> ${escapeHtml(data.returnNumber)}<br/>
    <strong>Order:</strong> ${escapeHtml(data.orderNumber)}<br/>
    <strong>Refund amount:</strong> USD ${escapeHtml(data.refundAmount.toFixed(2))}</p>
    ${note}
  `,
  );
};
