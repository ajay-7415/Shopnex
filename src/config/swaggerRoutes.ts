import { Router } from 'express';
import { ZodSchema } from 'zod';
import { authenticate } from '../presentation/middleware/auth.middleware';
import { requestSchemas } from '../presentation/middleware/validate.middleware';
import { uploadMultiple, uploadSingle } from '../presentation/middleware/upload.middleware';

type Schema = ReturnType<ZodSchema['toJSONSchema']>;
type RouteLayer = {
  handle: object;
  route?: { path: string; stack: Array<{ method: string; handle: object }> };
};
export type Paths = Record<string, Record<string, object>>;

const tags: Record<string, string> = {
  '/auth': 'Auth',
  '/users': 'Users',
  '/categories': 'Categories',
  '/products': 'Products',
  '/cart': 'Cart',
  '/coupons': 'Coupons',
  '/orders': 'Orders',
  '/payments': 'Payments',
  '/payment-reconciliation': 'Payment reconciliation',
  '/reviews': 'Reviews',
  '/wishlist': 'Wishlist',
  '/uploads': 'Uploads',
  '/emails': 'Emails',
  '/analytics': 'Analytics',
  '/cache': 'Cache',
  '/inventory': 'Inventory',
  '/jobs': 'Jobs',
  '/returns': 'Returns',
  '/audit-logs': 'Audit',
};

const created = new Set([
  '/auth/register',
  '/users/me/addresses',
  '/categories',
  '/products',
  '/coupons',
  '/orders',
  '/payments/checkout-session',
  '/reviews/products/{productId}',
  '/uploads/image',
  '/uploads/images',
  '/returns/orders/{orderId}',
]);
const noContent = new Set(['/users/{id}', '/coupons/{id}']);

function describeOperation(path: string, method: string, tag: string, handles: object[]) {
  const validator = handles
    .map((handle) => requestSchemas.get(handle))
    .find((schema): schema is ZodSchema => schema !== undefined);
  const { properties = {}, required = [] } = validator
    ? validator.toJSONSchema({ target: 'openapi-3.0', io: 'input', unrepresentable: 'any' })
    : {};
  const parameters = [];
  for (const match of path.matchAll(/\{(\w+)\}/g)) {
    const name = match[1];
    const params = properties.params as Schema | undefined;
    parameters.push({
      name,
      in: 'path',
      required: true,
      schema: params?.properties?.[name] ?? { type: 'string' },
    });
  }
  const query = properties.query as Schema | undefined;
  for (const [name, schema] of Object.entries(query?.properties ?? {})) {
    parameters.push({
      name,
      in: 'query',
      required: query?.required?.includes(name) ?? false,
      schema,
    });
  }
  if (path === '/payments/webhook') {
    parameters.push({
      name: 'Stripe-Signature',
      in: 'header',
      required: true,
      schema: { type: 'string' },
    });
  }
  if (path === '/payments/{id}/refund') {
    parameters.push({
      name: 'Idempotency-Key',
      in: 'header',
      required: false,
      schema: { type: 'string' },
    });
  }

  const singleImage = handles.includes(uploadSingle);
  const multipleImages = handles.includes(uploadMultiple);
  const image = { type: 'string', format: 'binary' };
  const multipart = singleImage || multipleImages;
  const body = multipart
    ? {
        type: 'object',
        required: [singleImage ? 'image' : 'images'],
        properties: singleImage
          ? { image }
          : { images: { type: 'array', maxItems: 5, items: image } },
      }
    : (properties.body ?? (path === '/payments/webhook' ? { type: 'object' } : undefined));
  if (multipart) {
    parameters.push({ name: 'folder', in: 'query', required: false, schema: { type: 'string' } });
  }

  const authenticated = handles.includes(authenticate);
  const status =
    method === 'post' && created.has(path)
      ? '201'
      : method === 'delete' && noContent.has(path)
        ? '204'
        : '200';
  const responses: Record<string, object> = {
    [status]: { description: status === '204' ? 'No content' : 'Successful response' },
  };
  if (path === '/products/export.csv') {
    responses[status] = {
      description: 'Product catalog CSV',
      content: { 'text/csv': { schema: { type: 'string' } } },
    };
  }
  if (validator || body) responses['400'] = { description: 'Invalid request' };
  if (authenticated) responses['401'] = { description: 'Authentication required' };

  return {
    summary: `${method.toUpperCase()} ${path}`,
    tags: [tag],
    ...(authenticated ? { security: [{ bearerAuth: [] }] } : {}),
    ...(parameters.length ? { parameters } : {}),
    ...(body
      ? {
          requestBody: {
            required: multipart || path === '/payments/webhook' || required.includes('body'),
            content: { [multipart ? 'multipart/form-data' : 'application/json']: { schema: body } },
          },
        }
      : {}),
    responses,
  };
}

export function describeRoutes(
  routers: readonly (readonly [string, Router])[],
  documented: Paths,
): Paths {
  const paths: Paths = {};
  for (const [prefix, router] of routers) {
    const sharedHandles: object[] = [];
    for (const { handle, route } of router.stack as RouteLayer[]) {
      if (!route) {
        sharedHandles.push(handle);
        continue;
      }
      const path = prefix + (route.path === '/' ? '' : route.path.replace(/:(\w+)/g, '{$1}'));
      const operations = (paths[path] ??= {});
      for (const method of new Set(route.stack.map((layer) => layer.method))) {
        const handles = [
          ...sharedHandles,
          ...route.stack.filter((layer) => layer.method === method).map((layer) => layer.handle),
        ];
        operations[method] = {
          ...describeOperation(path, method, tags[prefix], handles),
          ...documented[path]?.[method],
        };
      }
    }
  }
  for (const path of ['/health', '/ready']) {
    paths[path] = { ...documented[path], servers: [{ url: '/' }] };
  }
  return paths;
}
