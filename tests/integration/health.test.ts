import request from 'supertest';
import { createApp } from '../../src/app';
import express from 'express';

describe('Health Check Endpoints', () => {
  let app: express.Application;

  beforeAll(() => {
    // Set required env vars for tests
    process.env.JWT_SECRET = 'test-secret-key-for-testing-1234567890';
    process.env.NODE_ENV = 'test';
    app = createApp();
  });

  describe('GET /health', () => {
    it('should return 200 with healthy status', async () => {
      const response = await request(app).get('/health');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('healthy');
      expect(response.body.data.timestamp).toBeDefined();
      expect(response.body.data.uptime).toBeDefined();
      expect(response.body.errors).toEqual([]);
    });
  });

  describe('GET /ready', () => {
    it('should return 200 with ready status and subsystem diagnostics', async () => {
      const response = await request(app).get('/ready');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('ready');
      expect(response.body.data.checks).toBeDefined();
      expect(response.body.data.checks.database).toBeDefined();
      expect(response.body.data.checks.cache).toBeDefined();
      expect(response.body.data.memory).toBeDefined();
      expect(response.body.data.memory.heapUsed).toBeDefined();
      expect(response.body.data.memory.heapTotal).toBeDefined();
      expect(response.body.message).toContain('ready');
    });
  });

  describe('404 handler', () => {
    it('should return 404 for unknown routes', async () => {
      const response = await request(app).get('/nonexistent-route');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Route not found');
    });
  });

  describe('Security headers', () => {
    it('should include security headers from helmet', async () => {
      const response = await request(app).get('/health');

      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    });

    it('should include X-Request-Id in response', async () => {
      const response = await request(app).get('/health');

      expect(response.headers['x-request-id']).toBeDefined();
    });

    it('should use provided X-Request-Id if sent', async () => {
      const customId = 'test-request-id-123';
      const response = await request(app).get('/health').set('X-Request-Id', customId);

      expect(response.headers['x-request-id']).toBe(customId);
    });
  });
});
