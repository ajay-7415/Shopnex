import 'reflect-metadata';
import { InventoryService } from '../../../src/application/services/InventoryService';
import { NotFoundError } from '../../../src/shared/errors';

describe('InventoryService (Unit Tests)', () => {
  let inventoryService: InventoryService;
  let mockProductRepository: any;

  const sampleProducts = [
    {
      id: 'prod-1',
      name: 'Wireless Mouse',
      sku: 'WM-001',
      stock: 25,
      lowStockThreshold: 5,
      price: 29.99,
      isActive: true,
    },
    {
      id: 'prod-2',
      name: 'Mechanical Keyboard',
      sku: 'MK-002',
      stock: 3,
      lowStockThreshold: 5,
      price: 89.99,
      isActive: true,
    },
    {
      id: 'prod-3',
      name: 'USB-C Cable',
      sku: 'UC-003',
      stock: 0,
      lowStockThreshold: 5,
      price: 9.99,
      isActive: true,
    },
  ];

  beforeEach(() => {
    mockProductRepository = {
      findAll: jest.fn(async ({ page, limit, lowStockOnly, isActive }) => {
        const matching = sampleProducts.filter(
          (product) =>
            (!lowStockOnly || product.stock <= product.lowStockThreshold) &&
            (isActive === undefined || product.isActive === isActive),
        );
        return {
          products: matching.slice((page - 1) * limit, page * limit),
          total: matching.length,
        };
      }),
      findLowStock: jest.fn(async () =>
        sampleProducts.filter((p) => p.isActive && p.stock <= p.lowStockThreshold),
      ),
      findById: jest.fn((id: string) => {
        const found = sampleProducts.find((p) => p.id === id);
        return Promise.resolve(found || null);
      }),
      findBySku: jest.fn((sku: string) => {
        const found = sampleProducts.find((p) => p.sku === sku);
        return Promise.resolve(found || null);
      }),
      updateStock: jest.fn(
        (id: string, stock: number, _variantId?: string, lowStockThreshold?: number) => {
          const prod = sampleProducts.find((p) => p.id === id);
          if (!prod) return Promise.resolve(null);
          return Promise.resolve({
            ...prod,
            stock,
            lowStockThreshold: lowStockThreshold ?? prod.lowStockThreshold,
          });
        },
      ),
    };

    inventoryService = new InventoryService(mockProductRepository);
  });

  describe('getInventory', () => {
    it('should return inventory items with calculated stock statuses', async () => {
      const result = await inventoryService.getInventory({ page: 1, limit: 10 });

      expect(result.items).toHaveLength(3);
      expect(result.items[0].stockStatus).toBe('in_stock');
      expect(result.items[1].stockStatus).toBe('low_stock');
      expect(result.items[2].stockStatus).toBe('out_of_stock');
      expect(result.meta.total).toBe(3);
    });

    it('should filter low stock items when lowStockOnly is true', async () => {
      const result = await inventoryService.getInventory({ lowStockOnly: true });

      expect(result.items).toHaveLength(2); // prod-2 (3) and prod-3 (0)
      expect(result.items.every((i) => i.stock <= i.lowStockThreshold)).toBe(true);
      const firstPage = await inventoryService.getInventory({
        lowStockOnly: true,
        page: 1,
        limit: 1,
      });
      expect(firstPage.items.map((item) => item.productId)).toEqual(['prod-2']);
      expect(firstPage.meta.total).toBe(2);
    });
  });

  describe('getLowStockAlerts', () => {
    it('should return only active products that are at or below low-stock threshold', async () => {
      const alerts = await inventoryService.getLowStockAlerts();

      expect(alerts).toHaveLength(2);
      expect(alerts[0].sku).toBe('MK-002');
      expect(alerts[1].sku).toBe('UC-003');
    });
  });

  describe('updateStock', () => {
    it('should successfully update stock for an existing product', async () => {
      const updated = await inventoryService.updateStock('prod-1', {
        stock: 50,
        lowStockThreshold: 10,
      });

      expect(mockProductRepository.updateStock).toHaveBeenCalledWith('prod-1', 50, undefined, 10);
      expect(updated.stock).toBe(50);
      expect(updated.stockStatus).toBe('in_stock');
    });

    it('refuses a total that disagrees with the variants', async () => {
      const variant = { id: 'v', sku: 'V', name: 'V', price: 1, stock: 4 };
      const product = { ...sampleProducts[0], stock: 4, variants: [variant] };
      mockProductRepository.findById.mockResolvedValue(product);
      mockProductRepository.updateStock.mockResolvedValue(product);

      const message = expect.stringContaining('has variants');
      const { updatedCount, errors } = await inventoryService.bulkUpdateStock({
        items: [{ productId: 'prod-1', stock: 50 }],
      });
      expect({ updatedCount, errors }).toEqual({
        updatedCount: 0,
        errors: [{ identifier: 'prod-1', message }],
      });
      expect(mockProductRepository.updateStock).not.toHaveBeenCalled();

      // The unchanged total is accepted, so the threshold can still be edited.
      await inventoryService.updateStock('prod-1', { stock: 4, lowStockThreshold: 2 });
      expect(mockProductRepository.updateStock).toHaveBeenCalledWith('prod-1', 4, undefined, 2);
    });

    it('should throw NotFoundError if product does not exist', async () => {
      await expect(inventoryService.updateStock('non-existent-id', { stock: 10 })).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('bulkUpdateStock', () => {
    it('should update stock for multiple products by ID and SKU', async () => {
      const result = await inventoryService.bulkUpdateStock({
        items: [
          { productId: 'prod-1', stock: 100 },
          { sku: 'MK-002', stock: 15 },
          { sku: 'NON-EXISTENT', stock: 5 },
        ],
      });

      expect(result.updatedCount).toBe(2);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].identifier).toBe('NON-EXISTENT');
    });

    it('counts a product that disappears before the update as an error', async () => {
      mockProductRepository.updateStock.mockResolvedValueOnce(null);

      await expect(
        inventoryService.bulkUpdateStock({ items: [{ sku: 'MK-002', stock: 15 }] }),
      ).resolves.toEqual({
        updatedCount: 0,
        errors: [{ identifier: 'MK-002', message: 'Product not found' }],
      });
    });
  });
});
