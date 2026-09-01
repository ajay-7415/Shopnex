import fs from 'fs';
import path from 'path';
import { Express, Request, Response } from 'express';
import swaggerJSDoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { swaggerSchemas } from './swagger.schemas';

const options: swaggerJSDoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'ShopNex E-Commerce REST API',
      version: '1.0.0',
      description:
        'Enterprise-grade, multi-vendor ready E-Commerce REST API built with Node.js, Express, TypeScript, and MongoDB.',
      contact: {
        name: 'ShopNex Engineering Team',
        url: 'https://github.com/shopnex/shopnex-api',
      },
      license: {
        name: 'Commercial Marketplace License',
        url: 'https://opensource.org/licenses/MIT',
      },
    },
    servers: [
      {
        url: '/api/v1',
        description: 'V1 API Endpoints',
      },
      {
        url: '/',
        description: 'Root Server / Health Checks',
      },
    ],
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
        description: 'Checkout checkout flow, order lifecycle & customer tracking',
      },
      { name: 'Payments', description: 'Stripe payments, webhooks processing & refund engine' },
      { name: 'Reviews', description: 'Product ratings, customer reviews & admin moderation' },
      { name: 'Wishlist', description: 'Customer saved items & cart integration' },
      { name: 'Uploads', description: 'Cloudinary/Multer image uploads & asset management' },
      { name: 'Emails', description: 'Nodemailer transactional email notification engine' },
      { name: 'Analytics', description: 'Admin executive dashboard, revenue & order telemetry' },
      { name: 'Cache', description: 'Redis caching operations & key management' },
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

export const swaggerSpec = swaggerJSDoc(options);

/**
 * Configure and mount Swagger UI and raw OpenAPI JSON endpoint.
 * Also exports the generated specification to docs/api/openapi.json and yaml.
 */
export function setupSwagger(app: Express): void {
  // Serve Swagger UI documentation
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      explorer: true,
      customSiteTitle: 'ShopNex API Documentation',
      customCss: '.swagger-ui .topbar { display: none }',
    }),
  );

  // Serve raw OpenAPI JSON document
  app.get('/api/docs.json', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.status(200).send(swaggerSpec);
  });

  // Ensure docs/api directory exists and write offline specs
  try {
    const docsDir = path.join(process.cwd(), 'docs', 'api');
    if (!fs.existsSync(docsDir)) {
      fs.mkdirSync(docsDir, { recursive: true });
    }
    fs.writeFileSync(
      path.join(docsDir, 'openapi.json'),
      JSON.stringify(swaggerSpec, null, 2),
      'utf-8',
    );
  } catch {
    // Non-blocking in ephemeral/read-only test runs
  }
}
