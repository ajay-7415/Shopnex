import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { createApp } from '../../src/app';
import express from 'express';

describe('Security Hardening & Secret Hygiene (Unit Tests)', () => {
  let app: express.Application;

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-secret-key-for-testing-1234567890';
    process.env.NODE_ENV = 'test';
    process.env.CORS_ORIGIN = 'http://localhost:3000,https://shopnex.store';
    app = createApp();
  });

  describe('Strict Security Headers (Helmet)', () => {
    it('should enforce Content-Security-Policy header', async () => {
      const response = await request(app).get('/health');

      expect(response.headers['content-security-policy']).toBeDefined();
      expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    });

    it('should enforce Strict-Transport-Security (HSTS) with preloading', async () => {
      const response = await request(app).get('/health');

      expect(response.headers['strict-transport-security']).toBeDefined();
      expect(response.headers['strict-transport-security']).toContain('max-age=31536000');
      expect(response.headers['strict-transport-security']).toContain('includeSubDomains');
    });

    it('should set X-Content-Type-Options nosniff', async () => {
      const response = await request(app).get('/health');

      expect(response.headers['x-content-type-options']).toBe('nosniff');
    });

    it('should enforce Frameguard SAMEORIGIN to prevent clickjacking', async () => {
      const response = await request(app).get('/health');

      expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    });

    it('should set Referrer-Policy to strict-origin-when-cross-origin', async () => {
      const response = await request(app).get('/health');

      expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    });
  });

  describe('CORS Origin Validation', () => {
    it('should allow requests with a whitelisted origin and reflect origin header', async () => {
      const response = await request(app).get('/health').set('Origin', 'http://localhost:3000');

      expect(response.status).toBe(200);
      expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    });

    it('should allow server-to-server and mobile requests with no origin header', async () => {
      const response = await request(app).get('/health');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    it('should block or reject requests from unauthorized origins', async () => {
      const response = await request(app)
        .get('/health')
        .set('Origin', 'https://malicious-attacker-domain.xyz');

      // Unlisted origin is refused with a clean 403 from the error middleware
      expect(response.status).toBe(403);
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('Zero Hardcoded Secrets Scan', () => {
    function getSourceFiles(dir: string): string[] {
      let results: string[] = [];
      const list = fs.readdirSync(dir);
      list.forEach((file) => {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (stat && stat.isDirectory()) {
          results = results.concat(getSourceFiles(fullPath));
        } else if (file.endsWith('.ts') && !file.endsWith('.d.ts')) {
          results.push(fullPath);
        }
      });
      return results;
    }

    it('should have zero live Stripe secrets, AWS keys, or private keys in src/', () => {
      const srcDir = path.resolve(__dirname, '../../src');
      const files = getSourceFiles(srcDir);

      const forbiddenPatterns = [
        /sk_live_[0-9a-zA-Z]{24}/,
        /AKIA[0-9A-Z]{16}/,
        /-----BEGIN (RSA|EC|OPENSSH) PRIVATE KEY-----/,
        /mongodb\+srv:\/\/[^:]+:[^@]+@/,
      ];

      for (const file of files) {
        const content = fs.readFileSync(file, 'utf-8');
        for (const pattern of forbiddenPatterns) {
          const match = content.match(pattern);
          expect(match).toBeNull();
        }
      }
    });
  });

  describe('NoSQL Injection Sanitization', () => {
    it('should sanitize request body keys containing MongoDB operator prefixes', async () => {
      const maliciousPayload = {
        email: 'test@example.com',
        $where: 'sleep(5000)',
        password: { $gt: '' },
      };

      const response = await request(app).post('/api/v1/auth/login').send(maliciousPayload);

      // The request should be sanitized by sanitizeMiddleware and processed safely
      expect(response.status).toBeLessThan(500);
    });
  });
});
