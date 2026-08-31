import fs from 'fs';
import path from 'path';

describe('Institutional Documentation Standards (Unit Tests)', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const readmePath = path.join(rootDir, 'README.md');
  const contributingPath = path.join(rootDir, 'CONTRIBUTING.md');
  const changelogPath = path.join(rootDir, 'CHANGELOG.md');

  describe('README.md Specifications', () => {
    it('should exist in project root', () => {
      expect(fs.existsSync(readmePath)).toBe(true);
    });

    it('should contain a 2-Minute Quick Start Guide', () => {
      const content = fs.readFileSync(readmePath, 'utf-8');
      expect(content).toContain('2-Minute Quick Start Guide');
      expect(content).toContain('npm ci');
      expect(content).toContain('npm test');
      expect(content).toContain('npm run build');
      expect(content).toContain('npm start');
    });

    it('should document complete environment variables table', () => {
      const content = fs.readFileSync(readmePath, 'utf-8');
      expect(content).toContain('Environment Variables Matrix');
      expect(content).toContain('MONGODB_URI');
      expect(content).toContain('REDIS_HOST');
      expect(content).toContain('JWT_SECRET');
      expect(content).toContain('PORT');
    });

    it('should document Docker setup and API documentation endpoints', () => {
      const content = fs.readFileSync(readmePath, 'utf-8');
      expect(content).toContain('docker compose up --build');
      expect(content).toContain('/api/docs');
    });
  });

  describe('CONTRIBUTING.md Specifications', () => {
    it('should exist in project root', () => {
      expect(fs.existsSync(contributingPath)).toBe(true);
    });

    it('should document Conventional Commits and Code + Test Pairing Mandate', () => {
      const content = fs.readFileSync(contributingPath, 'utf-8');
      expect(content).toContain('Conventional Commits');
      expect(content).toContain('Code + Test Pairing Mandate');
      expect(content).toContain('Pull Request Checklist');
    });
  });

  describe('CHANGELOG.md Specifications', () => {
    it('should exist in project root', () => {
      expect(fs.existsSync(changelogPath)).toBe(true);
    });

    it('should adhere to Keep a Changelog standard', () => {
      const content = fs.readFileSync(changelogPath, 'utf-8');
      expect(content).toContain('Keep a Changelog');
      expect(content).toContain('[1.0.0]');
      expect(content).toContain('### Added');
      expect(content).toContain('### Security');
    });
  });
});
