import path from 'path';
import { Express, Request, Response, Router } from 'express';
import swaggerJSDoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { swaggerSchemas } from './swagger.schemas';
import { describeRoutes, Paths } from './swaggerRoutes';

const options: swaggerJSDoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'ShopNex E-Commerce REST API',
      version: '1.0.0',
      description:
        'E-commerce REST API with Node.js, Express, TypeScript, MongoDB, Redis, and Stripe.',
      contact: {
        name: 'ShopNex Engineering Team',
        url: 'https://github.com/shopnex/shopnex-api',
      },
    },
    servers: [{ url: '/api/v1', description: 'V1 API Endpoints' }],
    tags: [
      { name: 'Health', description: 'System health & readiness probes' },
      { name: 'Auth', description: 'Authentication, registration, JWT refresh & password reset' },
      { name: 'Users', description: 'User profile, address management & admin operations' },
      { name: 'Categories', description: 'Hierarchical category tree & catalog categorization' },
      {
        name: 'Products',
        description: 'Product catalog, search, filtering, variants & SKU tracking',
      },
      {
        name: 'Cart',
        description: 'Shopping cart operations, line-item management & calculations',
      },
      { name: 'Coupons', description: 'Discounts, promotional campaigns & validation engine' },
      {
        name: 'Orders',
        description: 'Checkout flow, order lifecycle & customer tracking',
      },
      { name: 'Payments', description: 'Stripe payments, webhooks processing & refund engine' },
      {
        name: 'Payment reconciliation',
        description: 'Read-only comparison of payments and orders with Stripe (admin)',
      },
      { name: 'Reviews', description: 'Product ratings, customer reviews & admin moderation' },
      { name: 'Wishlist', description: 'Customer saved items & cart integration' },
      { name: 'Uploads', description: 'Cloudinary/Multer image uploads & asset management' },
      { name: 'Emails', description: 'Nodemailer transactional email notification engine' },
      { name: 'Analytics', description: 'Admin executive dashboard, revenue & order telemetry' },
      { name: 'Cache', description: 'Redis caching operations & key management' },
      { name: 'Jobs', description: 'Background job queue: stats, dead jobs and replays (admin)' },
      { name: 'Returns', description: 'Customer returns, admin review, restock and refunds' },
      { name: 'Audit', description: 'Append-only record of changes made by staff (admin)' },
      {
        name: 'Inventory',
        description: 'Stock control, low-stock threshold alerts & bulk SKU adjustments',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter your JWT access token (Bearer <token>)',
        },
      },
      schemas: swaggerSchemas,
    },
  },
  apis: [
    path.join(__dirname, '../presentation/routes/*.ts').replace(/\\/g, '/'),
    path.join(__dirname, '../presentation/routes/v1/*.ts').replace(/\\/g, '/'),
    path.join(__dirname, '../presentation/routes/*.js').replace(/\\/g, '/'),
    path.join(__dirname, '../presentation/routes/v1/*.js').replace(/\\/g, '/'),
  ],
};

export const swaggerSpec = swaggerJSDoc(options) as { paths: Paths };

export function createSwaggerSpec(routers: readonly (readonly [string, Router])[]) {
  return {
    ...swaggerSpec,
    paths: describeRoutes(routers, swaggerSpec.paths),
  };
}

export function setupSwagger(app: Express, routers: readonly (readonly [string, Router])[]): void {
  const spec = createSwaggerSpec(routers);
  // Serve Swagger UI documentation
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(spec, {
      explorer: true,
      customSiteTitle: 'ShopNex API Documentation',
      customCss: '.swagger-ui .topbar { display: none }',
    }),
  );

  // Serve raw OpenAPI JSON document
  app.get('/api/docs.json', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.status(200).send(spec);
  });
}
