import fs from 'fs';
import path from 'path';

describe('Documentation & Release Consistency (Unit Tests)', () => {
  const rootDir = path.resolve(__dirname, '../../');

  it('should include inventory endpoints in README.md', () => {
    const readme = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
    expect(readme).toContain('/api/v1/inventory');
    expect(readme).toContain('/api/v1/inventory/low-stock');
    expect(readme).toContain('/api/v1/inventory/bulk-update');
    expect(readme).toContain('37 suites, 370+ tests');
  });

  it('should document 1.1.0 release with inventory features in CHANGELOG.md', () => {
    const changelog = fs.readFileSync(path.join(rootDir, 'CHANGELOG.md'), 'utf8');
    expect(changelog).toContain('## [1.1.0]');
    expect(changelog).toContain('Inventory Management Engine');
    expect(changelog).toContain('Inventory OpenAPI Specifications');
  });

  it('should have all build phases marked complete in task.md', () => {
    const taskMd = fs.readFileSync(path.join(rootDir, 'task.md'), 'utf8');
    expect(taskMd).not.toContain('- [ ]');
    expect(taskMd).toContain('- [x] Inventory module');
  });
});
