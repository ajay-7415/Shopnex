import fs from 'fs';
import path from 'path';

describe('Documentation & Release Consistency (Unit Tests)', () => {
  const rootDir = path.resolve(__dirname, '../../');

  it('should include inventory endpoints in README.md', () => {
    const readme = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
    expect(readme).toContain('/api/v1/inventory');
    expect(readme).toContain('/api/v1/inventory/low-stock');
    expect(readme).toContain('/api/v1/inventory/bulk-update');
  });

  it('should document 1.1.0 release with inventory features in CHANGELOG.md', () => {
    const changelog = fs.readFileSync(path.join(rootDir, 'CHANGELOG.md'), 'utf8');
    expect(changelog).toContain('## [1.1.0]');
    expect(changelog).toContain('Inventory Management Engine');
    expect(changelog).toContain('Inventory OpenAPI Specifications');
  });

  it('links the buyer walkthrough to the tracked Postman collection', () => {
    const readme = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
    const collectionPath = 'docs/api/ShopNex.postman_collection.json';
    expect(readme).toContain(collectionPath);
    const collection = JSON.parse(fs.readFileSync(path.join(rootDir, collectionPath), 'utf8'));
    expect(collection.item).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'Place order from cart' })]),
    );
  });
});
