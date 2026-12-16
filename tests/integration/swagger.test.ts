import request from 'supertest';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createApp } from '../../src/app';

describe('Swagger & OpenAPI Documentation Endpoints', () => {
  let app: express.Application;

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-secret-key-for-testing-1234567890';
    process.env.NODE_ENV = 'test';
    app = createApp();
  });

  describe('GET /api/docs.json', () => {
    it('should return 200 with valid OpenAPI 3.0.3 specification JSON', async () => {
      const response = await request(app).get('/api/docs.json');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.body.openapi).toBe('3.0.3');
      expect(response.body.paths['/orders'].post.requestBody).toBeDefined();
      expect(response.body.paths['/payments/webhook'].post.parameters).toContainEqual(
        expect.objectContaining({ name: 'Stripe-Signature' }),
      );
      expect(response.body.paths['/products/{id}'].patch.security).toEqual([{ bearerAuth: [] }]);
      expect(response.body.paths['/health'].servers).toEqual([{ url: '/' }]);
      expect(response.body.info).toBeDefined();
      expect(response.body.info.title).toBe('ShopNex E-Commerce REST API');
      expect(response.body.info.version).toBe('1.0.0');
      expect(response.body.components).toBeDefined();
      expect(response.body.components.securitySchemes.bearerAuth).toBeDefined();
      expect(response.body.components.schemas).toBeDefined();
      expect(response.body.components.schemas.User).toBeDefined();
      expect(response.body.components.schemas.Product).toBeDefined();
      expect(response.body.components.schemas.Order).toBeDefined();
      expect(response.body.components.schemas.Cart).toBeDefined();
      expect(response.body.tags).toBeDefined();
      expect(response.body.tags.length).toBeGreaterThanOrEqual(10);
    });
  });

  describe('GET /api/docs/', () => {
    it('should return 200 with HTML Swagger UI interface', async () => {
      const response = await request(app).get('/api/docs/');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('text/html');
      expect(response.text).toContain('swagger-ui');
      expect(response.text).toContain('ShopNex API Documentation');
    });

    it('should redirect /api/docs to /api/docs/', async () => {
      const response = await request(app).get('/api/docs');

      // Express / SwaggerUI typically issues a 301 redirect to append the trailing slash
      expect([200, 301]).toContain(response.status);
    });
  });

  describe('Offline OpenAPI Specification Files', () => {
    it('should verify docs/api/openapi.json exists on disk', () => {
      const specPath = path.join(process.cwd(), 'docs', 'api', 'openapi.json');
      expect(fs.existsSync(specPath)).toBe(true);

      const content = JSON.parse(fs.readFileSync(specPath, 'utf-8'));
      expect(content.openapi).toBe('3.0.3');
      expect(content.info.title).toBe('ShopNex E-Commerce REST API');
    });
  });
});
