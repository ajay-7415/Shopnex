import fs from 'fs';
import path from 'path';

describe('Docker & Compose Infrastructure (Unit Tests)', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const dockerfilePath = path.join(rootDir, 'Dockerfile');
  const composePath = path.join(rootDir, 'docker-compose.yml');
  const dockerignorePath = path.join(rootDir, '.dockerignore');

  describe('Dockerfile Specifications', () => {
    it('should exist in project root', () => {
      expect(fs.existsSync(dockerfilePath)).toBe(true);
    });

    it('should implement multi-stage build pattern', () => {
      const content = fs.readFileSync(dockerfilePath, 'utf-8');

      expect(content).toContain('FROM node:24-alpine AS base');
      expect(content).toContain('FROM base AS dependencies');
      expect(content).toContain('FROM base AS builder');
      expect(content).toContain('FROM node:24-alpine AS production');
    });

    it('runs as an unprivileged user that cannot change the application files', () => {
      const content = fs.readFileSync(dockerfilePath, 'utf-8');
      const production = content.slice(content.indexOf('AS production'));

      expect(production).toMatch(/^USER node\r?$/m);
      // Without --chown, copied files belong to root, whatever USER says.
      expect(production.match(/^COPY .+/gm)).toHaveLength(3);
      expect(production).not.toContain('--chown');
    });

    it('should expose port 3000 and run dist/server.js', () => {
      const content = fs.readFileSync(dockerfilePath, 'utf-8');

      expect(content).toContain('EXPOSE 3000');
      expect(content).toContain('CMD ["node", "dist/server.js"]');
    });
  });

  describe('Docker Compose Orchestration', () => {
    it('should exist in project root', () => {
      expect(fs.existsSync(composePath)).toBe(true);
    });

    it('should configure mongo, redis, and api services', () => {
      const content = fs.readFileSync(composePath, 'utf-8');

      expect(content).toContain('mongo:');
      expect(content).toContain('redis:');
      expect(content).toContain('api:');
      expect(content).toContain('image: mongo:7.0');
      expect(content).toContain('image: redis:7-alpine');
    });

    it('should declare healthchecks for database and cache services', () => {
      const content = fs.readFileSync(composePath, 'utf-8');

      expect(content).toContain('mongosh');
      expect(content).toContain('redis-cli');
      expect(content).toContain('condition: service_healthy');
    });

    it('gives no container new privileges, and the API no capabilities or writable files', () => {
      const content = fs.readFileSync(composePath, 'utf-8').replace(/\r\n/g, '\n');
      const services = content
        .split(/^volumes:$/m)[0]
        .split(/^ {2}(?=\w+:$)/m)
        .slice(1);
      const locked = '    security_opt:\n      - no-new-privileges:true\n';

      expect(services).toHaveLength(3);
      for (const service of services) expect(service).toContain(locked);
      const api = services.find((service) => service.startsWith('api:'));
      expect(api).toContain('    read_only: true\n    tmpfs:\n      - /tmp\n');
      expect(api).toContain('    cap_drop:\n      - ALL\n');
      expect(api).not.toContain('cap_add');
    });

    it('should declare persistent named volumes', () => {
      const content = fs.readFileSync(composePath, 'utf-8');

      expect(content).toContain('shopnex_mongodata:');
      expect(content).toContain('shopnex_redisdata:');
    });
  });

  describe('.dockerignore Configuration', () => {
    it('should exist and ignore sensitive, development, and temporary files', () => {
      expect(fs.existsSync(dockerignorePath)).toBe(true);

      const content = fs.readFileSync(dockerignorePath, 'utf-8');
      expect(content).toContain('node_modules');
      expect(content).toContain('.env');
      expect(content).toContain('coverage');
      expect(content).toContain('dist');
    });
  });
});
