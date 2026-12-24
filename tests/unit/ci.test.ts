import fs from 'fs';
import path from 'path';

describe('CI/CD Pipeline Specifications (Unit Tests)', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const ciWorkflowPath = path.join(rootDir, '.github', 'workflows', 'ci.yml');
  const packageJsonPath = path.join(rootDir, 'package.json');

  describe('GitHub Actions Workflow File', () => {
    it('should exist at .github/workflows/ci.yml', () => {
      expect(fs.existsSync(ciWorkflowPath)).toBe(true);
    });

    it('should trigger on push and pull_request to main and develop branches', () => {
      const content = fs.readFileSync(ciWorkflowPath, 'utf-8');

      expect(content).toContain('push:');
      expect(content).toContain('pull_request:');
      expect(content).toContain('branches: [main, develop]');
    });

    it('should declare matrix strategy and containerized services for mongodb and redis', () => {
      const content = fs.readFileSync(ciWorkflowPath, 'utf-8');

      expect(content).toContain('matrix:');
      expect(content).toContain('mongodb:');
      expect(content).toContain('image: mongo:7.0');
      expect(content).toContain('redis:');
      expect(content).toContain('image: redis:7-alpine');
    });

    it('should execute the enterprise validation steps including linting and coverage artifact upload', () => {
      const content = fs.readFileSync(ciWorkflowPath, 'utf-8');

      expect(content).toContain('npm ci');
      expect(content).toContain('npm run lint');
      expect(content).toContain('npm run format:check');
      expect(content).toContain('npm run typecheck');
      expect(content).toContain('npm run test:coverage');
      expect(content).toContain('actions/upload-artifact');
      expect(content).toContain('npm run build');
      expect(content).toContain('npm run audit:deps');
    });
  });

  it('gives workflows read access only, runs pinned actions and leaves no token behind', () => {
    const content = fs.readFileSync(ciWorkflowPath, 'utf-8').replace(/\r\n/g, '\n');
    const actions = content.match(/uses: .+/g) ?? [];

    // A tag can be moved to other code at any time; a commit hash cannot.
    expect(actions).not.toHaveLength(0);
    expect(actions.filter((line) => !/@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(line))).toEqual([]);
    expect(content).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(content).not.toMatch(/^ +permissions:|: write/m);
    expect(content.match(/persist-credentials: false/g)).toHaveLength(
      content.match(/actions\/checkout@/g)!.length,
    );
  });

  describe('Package.json CI Scripts', () => {
    it('should declare format:check, typecheck, and audit:deps scripts', () => {
      const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));

      expect(pkg.scripts['format:check']).toBeDefined();
      expect(pkg.scripts['typecheck']).toBeDefined();
      expect(pkg.scripts['audit:deps']).toBeDefined();
      expect(pkg.scripts['build']).toBeDefined();
      expect(pkg.scripts['test:coverage']).toBeDefined();
      expect(pkg.scripts['lint']).toBeDefined();
    });

    it('should declare eslint and typescript-eslint devDependencies', () => {
      const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));

      expect(pkg.devDependencies['eslint']).toBeDefined();
      expect(pkg.devDependencies['@typescript-eslint/parser']).toBeDefined();
      expect(pkg.devDependencies['@typescript-eslint/eslint-plugin']).toBeDefined();
    });
  });

  describe('Dependency Health & Dependabot Configuration', () => {
    const dependabotPath = path.join(rootDir, '.github', 'dependabot.yml');
    const lockfilePath = path.join(rootDir, 'package-lock.json');

    it('should have a committed package-lock.json at repository root', () => {
      expect(fs.existsSync(lockfilePath)).toBe(true);
    });

    it('should configure dependabot.yml for npm with weekly schedule', () => {
      expect(fs.existsSync(dependabotPath)).toBe(true);
      const content = fs.readFileSync(dependabotPath, 'utf-8');
      expect(content).toMatch(/package-ecosystem:\s*["']npm["']/);
      expect(content).toMatch(/interval:\s*["']weekly["']/);
    });
  });

  describe('Automated Coverage Gate Thresholds', () => {
    const jestConfigPath = path.join(rootDir, 'jest.config.js');

    it('should configure 70%+ global thresholds for branches, functions, lines, and statements', () => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const jestConfig = require(jestConfigPath);
      expect(jestConfig.coverageThreshold).toBeDefined();
      expect(jestConfig.coverageThreshold.global).toBeDefined();
      expect(jestConfig.coverageThreshold.global.branches).toBeGreaterThanOrEqual(70);
      expect(jestConfig.coverageThreshold.global.functions).toBeGreaterThanOrEqual(70);
      expect(jestConfig.coverageThreshold.global.lines).toBeGreaterThanOrEqual(70);
      expect(jestConfig.coverageThreshold.global.statements).toBeGreaterThanOrEqual(70);
    });
  });
});
