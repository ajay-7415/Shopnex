import { swaggerSpec } from '../../src/config/swagger';

describe('Swagger Documentation for Inventory (Unit Tests)', () => {
  const spec = swaggerSpec as any;

  it('should include Inventory in Swagger tags', () => {
    const tags = spec.tags || [];
    const inventoryTag = tags.find((t: any) => t.name === 'Inventory');
    expect(inventoryTag).toBeDefined();
    expect(inventoryTag?.description).toContain('Stock control');
  });

  it('should include Inventory schemas in components.schemas', () => {
    const schemas = spec.components?.schemas || {};
    expect(schemas.InventoryItem).toBeDefined();
    expect(schemas.UpdateInventoryStockRequest).toBeDefined();
    expect(schemas.BulkInventoryUpdateRequest).toBeDefined();
  });

  it('should document inventory endpoints under swaggerSpec.paths', () => {
    const paths = spec.paths || {};

    expect(paths['/inventory']).toBeDefined();
    expect(paths['/inventory']?.get).toBeDefined();
    expect(paths['/inventory']?.get?.tags).toContain('Inventory');

    expect(paths['/inventory/low-stock']).toBeDefined();
    expect(paths['/inventory/low-stock']?.get).toBeDefined();

    expect(paths['/inventory/{id}']).toBeDefined();
    expect(paths['/inventory/{id}']?.patch).toBeDefined();

    expect(paths['/inventory/bulk-update']).toBeDefined();
    expect(paths['/inventory/bulk-update']?.post).toBeDefined();
  });
});
