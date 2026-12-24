import { v1Routes } from '../../src/presentation/routes/v1';

/**
 * Who may call a route:
 * - `public`: anyone, signed in or not.
 * - `customer`: any signed-in user. The route acts on the caller's own data or on shared data.
 * - `owner`: any signed-in user, for a record that belongs to one customer. Everyone else is
 *   refused, except staff where `staff: true`.
 * - `staff`: admins and super admins only.
 */
export type RoutePolicy =
  { access: 'public' | 'customer' | 'staff' } | { access: 'owner'; staff: boolean };

const PUBLIC: RoutePolicy = { access: 'public' };
const CUSTOMER: RoutePolicy = { access: 'customer' };
const STAFF: RoutePolicy = { access: 'staff' };
const OWNER: RoutePolicy = { access: 'owner', staff: false };
const OWNER_OR_STAFF: RoutePolicy = { access: 'owner', staff: true };

/** Every route of the API. A route missing from this table fails the access control tests. */
export const ROUTE_POLICIES: Record<string, RoutePolicy> = {
  'POST /auth/register': PUBLIC,
  'POST /auth/login': PUBLIC,
  'POST /auth/refresh': PUBLIC,
  'POST /auth/forgot-password': PUBLIC,
  'POST /auth/reset-password': PUBLIC,
  'POST /auth/verify-email': PUBLIC,
  'GET /auth/me': CUSTOMER,
  'POST /auth/logout': CUSTOMER,
  'POST /auth/logout-all': CUSTOMER,
  'POST /auth/change-password': CUSTOMER,
  'POST /auth/resend-verification': CUSTOMER,
  'GET /auth/sessions': CUSTOMER,
  'DELETE /auth/sessions/:id': OWNER,

  'GET /users/me': CUSTOMER,
  'PATCH /users/me': CUSTOMER,
  'DELETE /users/me': CUSTOMER,
  'GET /users/me/addresses': CUSTOMER,
  'POST /users/me/addresses': CUSTOMER,
  'PATCH /users/me/addresses/:addressId': OWNER,
  'DELETE /users/me/addresses/:addressId': OWNER,
  'POST /users/me/addresses/:addressId/default': OWNER,
  'GET /users': STAFF,
  'GET /users/:id': STAFF,
  'PATCH /users/:id/role': STAFF,
  'PATCH /users/:id/status': STAFF,
  'DELETE /users/:id': STAFF,

  'GET /categories': PUBLIC,
  'GET /categories/tree': PUBLIC,
  'GET /categories/slug/:slug': PUBLIC,
  'GET /categories/:id': PUBLIC,
  'POST /categories': STAFF,
  'PATCH /categories/:id': STAFF,
  'DELETE /categories/:id': STAFF,

  'GET /products': PUBLIC,
  'GET /products/featured': PUBLIC,
  'GET /products/slug/:slug': PUBLIC,
  'GET /products/:id': PUBLIC,
  'GET /products/export.csv': STAFF,
  'GET /products/admin/all': STAFF,
  'GET /products/admin/:id': STAFF,
  'POST /products': STAFF,
  'PATCH /products/:id': STAFF,
  'PATCH /products/:id/stock': STAFF,
  'DELETE /products/:id': STAFF,

  'GET /cart': CUSTOMER,
  'DELETE /cart': CUSTOMER,
  'POST /cart/items': CUSTOMER,
  'PATCH /cart/items/:productId': CUSTOMER,
  'DELETE /cart/items/:productId': CUSTOMER,

  'POST /coupons/validate': CUSTOMER,
  'GET /coupons/code/:code': CUSTOMER,
  'GET /coupons': STAFF,
  'GET /coupons/:id': STAFF,
  'POST /coupons': STAFF,
  'PATCH /coupons/:id': STAFF,
  'DELETE /coupons/:id': STAFF,

  'POST /orders': CUSTOMER,
  'GET /orders': CUSTOMER,
  'GET /orders/:id': OWNER_OR_STAFF,
  'GET /orders/:id/tracking': OWNER_OR_STAFF,
  'GET /orders/:id/receipt': OWNER_OR_STAFF,
  'PATCH /orders/:id/cancel': OWNER,
  'GET /orders/admin/all': STAFF,
  'PATCH /orders/:id/status': STAFF,

  // Stripe signs its webhook calls, which takes the place of a sign-in.
  'POST /payments/webhook': PUBLIC,
  'POST /payments/checkout-session': OWNER,
  'GET /payments/:id': OWNER_OR_STAFF,
  'GET /payments/order/:orderId': OWNER_OR_STAFF,
  'POST /payments/:id/refund': STAFF,

  'GET /payment-reconciliation': STAFF,
  'POST /payment-reconciliation/runs': STAFF,

  'GET /reviews/products/:productId': PUBLIC,
  'POST /reviews/products/:productId': CUSTOMER,
  'DELETE /reviews/:id': OWNER_OR_STAFF,
  'GET /reviews/admin': STAFF,
  'PATCH /reviews/:id/status': STAFF,

  'GET /wishlist': CUSTOMER,
  'DELETE /wishlist': CUSTOMER,
  'POST /wishlist/products/:productId': CUSTOMER,
  'DELETE /wishlist/products/:productId': CUSTOMER,
  'POST /wishlist/products/:productId/move-to-cart': CUSTOMER,

  'POST /uploads/image': STAFF,
  'POST /uploads/images': STAFF,
  'DELETE /uploads/:publicId': STAFF,

  'POST /returns/orders/:orderId': OWNER,
  'GET /returns': CUSTOMER,
  'GET /returns/:id': OWNER_OR_STAFF,
  'POST /returns/:id/cancel': OWNER,
  'GET /returns/admin/all': STAFF,
  'POST /returns/:id/approve': STAFF,
  'POST /returns/:id/reject': STAFF,
  'POST /returns/:id/receive': STAFF,
  'POST /returns/:id/refund': STAFF,

  'POST /emails/test': STAFF,
  'GET /analytics/overview': STAFF,
  'GET /analytics/sales': STAFF,
  'GET /analytics/top-products': STAFF,
  'GET /analytics/order-status': STAFF,
  'POST /cache/flush': STAFF,
  'GET /cache/health': STAFF,
  'GET /inventory': STAFF,
  'GET /inventory/low-stock': STAFF,
  'PATCH /inventory/:id': STAFF,
  'POST /inventory/bulk-update': STAFF,
  'GET /jobs/stats': STAFF,
  'GET /jobs/dead': STAFF,
  'POST /jobs/:id/retry': STAFF,
  'GET /audit-logs': STAFF,
};

interface Layer {
  handle: { stack?: Layer[] };
  route?: { path: string; stack: Array<{ method: string }> };
}

type Route = NonNullable<Layer['route']>;

/** Every route object below a router or app, however deeply it is mounted. */
export function findRoutes(stack: readonly Layer[]): Route[] {
  return stack.flatMap(({ route, handle }) => (route ? [route] : findRoutes(handle.stack ?? [])));
}

/** The registered API routes as "METHOD /path" keys, relative to the API prefix. */
export function registeredRoutes(): string[] {
  return v1Routes.flatMap(([prefix, router]) =>
    findRoutes(router.stack as unknown as Layer[]).flatMap(({ path, stack }) =>
      [...new Set(stack.map(({ method }) => method.toUpperCase()))].map(
        (method) => `${method} ${prefix}${path === '/' ? '' : path}`,
      ),
    ),
  );
}
