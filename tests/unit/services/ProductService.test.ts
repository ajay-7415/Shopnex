import 'reflect-metadata';
import { ProductService } from '../../../src/application/services/ProductService';
import { IProductRepository } from '../../../src/application/interfaces/IProductRepository';
import { ICategoryRepository } from '../../../src/application/interfaces/ICategoryRepository';
import { NotFoundError, ConflictError } from '../../../src/shared/errors';
import { IProduct } from '../../../src/domain/entities/Product';
import { ProductQueryDto } from '../../../src/application/dtos/product.dto';
import { updateProductSchema } from '../../../src/presentation/validators/product.validator';
import { ProductStatus } from '../../../src/domain/enums/ProductStatus';
import { RedisCacheService } from '../../../src/infrastructure/cache/RedisCacheService';

describe('ProductService (Unit Tests)', () => {
  let productService: ProductService;
  let mockProductRepo: jest.Mocked<IProductRepository>;
  let mockCategoryRepo: jest.Mocked<ICategoryRepository>;

  const mockProduct: IProduct = {
    id: 'prod-123',
    name: 'Wireless Noise Canceling Headphones',
    slug: 'wireless-noise-canceling-headphones',
    sku: 'SKU-HEADPHONE-01',
    description: 'Premium sound',
    shortDescription: 'Wireless headphones',
    price: 299.99,
    compareAtPrice: 349.99,
    costPrice: 150.0,
    stock: 50,
    lowStockThreshold: 10,
    status: ProductStatus.PUBLISHED,
    categoryId: 'cat-root-1',
    tags: ['audio', 'wireless', 'bluetooth'],
    images: ['https://example.com/image.jpg'],
    variants: [
      {
        id: 'var-1',
        sku: 'SKU-HEADPHONE-01-BLK',
        name: 'Black',
        price: 299.99,
        stock: 30,
      },
      {
        id: 'var-2',
        sku: 'SKU-HEADPHONE-01-SLV',
        name: 'Silver',
        price: 299.99,
        stock: 20,
      },
    ],
    attributes: { brand: 'Sony', color: 'Black' },
    averageRating: 4.8,
    reviewCount: 12,
    isFeatured: true,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockProductRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findBySlug: jest.fn(),
      findBySku: jest.fn(),
      findAll: jest.fn(),
      findLowStock: jest.fn(),
      findFeatured: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      updateStock: jest.fn(),
      existsBySlug: jest.fn(),
      existsBySku: jest.fn(),
    };

    mockCategoryRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findBySlug: jest.fn(),
      findAll: jest.fn(),
      findAllRaw: jest.fn(),
      findChildren: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      existsBySlug: jest.fn(),
      countProducts: jest.fn(),
      updateChildrenParent: jest.fn(),
      updateChildrenLevel: jest.fn(),
    };

    productService = new ProductService(
      mockProductRepo,
      mockCategoryRepo,
      { run: (operation) => operation() },
      new RedisCacheService(),
    );
  });

  describe('createProduct', () => {
    it('should create product with auto-generated slug and SKU when valid', async () => {
      mockProductRepo.existsBySlug.mockResolvedValue(false);
      mockProductRepo.existsBySku.mockResolvedValue(false);
      mockProductRepo.create.mockResolvedValue(mockProduct);

      const result = await productService.createProduct({
        name: 'Wireless Noise Canceling Headphones',
        price: 299.99,
        stock: 50,
      });

      expect(result).toEqual(mockProduct);
      expect(mockProductRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Wireless Noise Canceling Headphones',
          price: 299.99,
          stock: 50,
        }),
      );
    });

    it('should validate category existence if categoryId provided', async () => {
      mockCategoryRepo.findById.mockResolvedValue(null);

      await expect(
        productService.createProduct({
          name: 'Sample',
          price: 10,
          categoryId: 'non-existent-cat',
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it('should throw ConflictError if custom slug exists', async () => {
      mockProductRepo.existsBySlug.mockResolvedValue(true);

      await expect(
        productService.createProduct({
          name: 'Sample',
          slug: 'custom-slug',
          price: 10,
        }),
      ).rejects.toThrow(ConflictError);
    });

    it('should throw ConflictError if custom SKU exists', async () => {
      mockProductRepo.existsBySlug.mockResolvedValue(false);
      mockProductRepo.existsBySku.mockResolvedValue(true);

      await expect(
        productService.createProduct({
          name: 'Sample',
          sku: 'SKU-EXISTING',
          price: 10,
        }),
      ).rejects.toThrow(ConflictError);
    });
  });

  describe('getProductById', () => {
    it('should return product when found', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);

      const result = await productService.getProductById('prod-123');
      expect(result).toEqual(mockProduct);
    });

    it('should throw NotFoundError when product does not exist', async () => {
      mockProductRepo.findById.mockResolvedValue(null);

      await expect(productService.getProductById('invalid-id')).rejects.toThrow(NotFoundError);
    });
  });

  describe('getProductBySlug', () => {
    it('should return product when slug matches', async () => {
      mockProductRepo.findBySlug.mockResolvedValue(mockProduct);

      const result = await productService.getProductBySlug('wireless-noise-canceling-headphones');
      expect(result).toEqual(mockProduct);
    });

    it('should throw NotFoundError when slug not found', async () => {
      mockProductRepo.findBySlug.mockResolvedValue(null);

      await expect(productService.getProductBySlug('unknown-slug')).rejects.toThrow(NotFoundError);
    });
  });

  describe('listProducts & getFeaturedProducts', () => {
    it('should return paginated products', async () => {
      mockProductRepo.findAll.mockResolvedValue({
        products: [mockProduct],
        total: 1,
      });

      const result = await productService.listProducts({ page: 1, limit: 10 });
      expect(result.products).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });

    it('counts the storefront once for visitors who browse without filters', async () => {
      const count = jest.fn().mockResolvedValue(42);
      mockProductRepo.findAll.mockImplementation(async (_query, reuseTotal) => ({
        products: [],
        total: reuseTotal ? await reuseTotal(count) : 7,
      }));
      const total = async (query: ProductQueryDto) =>
        (await productService.listProducts(query)).meta.total;
      const storefrontOnly = true;

      await expect(total({ storefrontOnly })).resolves.toBe(42);
      await expect(total({ storefrontOnly, page: 3, sortBy: 'price' })).resolves.toBe(42);
      expect(count).toHaveBeenCalledTimes(1);

      await total({ storefrontOnly, inStock: true });
      expect(count).toHaveBeenCalledTimes(2);

      // Lists of their own, and the admin list, which must be exact.
      await expect(total({ storefrontOnly, categoryId: 'cat-1' })).resolves.toBe(7);
      await expect(total({ storefrontOnly, search: 'lamp' })).resolves.toBe(7);
      await expect(total({})).resolves.toBe(7);
    });

    it('should return featured products list', async () => {
      mockProductRepo.findFeatured.mockResolvedValue([mockProduct]);

      const result = await productService.getFeaturedProducts(5);
      expect(result).toHaveLength(1);
      expect(mockProductRepo.findFeatured).toHaveBeenCalledWith(5);
    });
  });

  describe('updateProduct & updateStock', () => {
    it('should update product details', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockProductRepo.update.mockResolvedValue({
        ...mockProduct,
        price: 249.99,
      });

      const updated = await productService.updateProduct('prod-123', { price: 249.99 });
      expect(updated.price).toBe(249.99);
    });

    it('gives a new variant a SKU that no kept variant uses', async () => {
      const kept = { id: 'var-2', sku: 'SKU-HEADPHONE-01-V2', name: 'Two', price: 1, stock: 1 };
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, variants: [kept] });
      mockProductRepo.update.mockResolvedValue(mockProduct);

      await productService.updateProduct('prod-123', {
        variants: [{ id: 'var-2' }, { name: 'New' }, { name: 'Newer' }],
      });

      const skus = mockProductRepo.update.mock.calls[0][1].variants!.map(({ sku }) => sku);
      expect(skus[0]).toBe(kept.sku);
      expect(new Set(skus).size).toBe(3);
    });

    it('rejects variants that share a SKU', async () => {
      const variants = [
        { sku: 'same', name: 'A', price: 1, stock: 1 },
        { sku: 'SAME ', name: 'B', price: 1, stock: 1 },
      ];
      mockProductRepo.findById.mockResolvedValue(mockProduct);

      await expect(productService.updateProduct('prod-123', { variants })).rejects.toThrow(
        "Variant SKU 'SAME' is used more than once",
      );
      await expect(
        productService.createProduct({ name: 'New', price: 1, variants }),
      ).rejects.toThrow("Variant SKU 'SAME' is used more than once");
    });

    it('keeps the fields a variant update leaves out', async () => {
      const variant = {
        id: 'var-1',
        sku: 'SKU-BLK',
        name: 'Black',
        price: 120,
        stock: 7,
        attributes: { color: 'black' },
        image: 'black.jpg',
      };
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, variants: [variant] });
      mockProductRepo.update.mockResolvedValue(mockProduct);

      await productService.updateProduct('prod-123', { variants: [{ id: 'var-1', price: 99 }] });

      expect(mockProductRepo.update).toHaveBeenCalledWith(
        'prod-123',
        expect.objectContaining({ stock: 7, variants: [{ ...variant, price: 99 }] }),
      );
    });

    it('clears the price a variant is compared with', async () => {
      const variant = { ...mockProduct.variants[0], compareAtPrice: 400 };
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, variants: [variant] });
      mockProductRepo.update.mockResolvedValue(mockProduct);

      const { body } = updateProductSchema.parse({
        params: { id: 'prod-123' },
        body: { variants: [{ id: 'var-1', compareAtPrice: null }] },
      });
      await productService.updateProduct('prod-123', body);

      const [saved] = mockProductRepo.update.mock.calls[0][1].variants!;
      expect(saved).toMatchObject({ id: 'var-1', price: variant.price, stock: variant.stock });
      expect(saved.compareAtPrice).toBeUndefined();
    });

    it.each([
      [ProductStatus.PUBLISHED, 0, ProductStatus.OUT_OF_STOCK],
      [ProductStatus.OUT_OF_STOCK, 4, ProductStatus.PUBLISHED],
      [ProductStatus.DRAFT, 4, undefined],
    ])('moves a %s product with stock set to %i to %s', async (status, stock, expected) => {
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, variants: [], status });
      mockProductRepo.update.mockResolvedValue(mockProduct);

      await productService.updateProduct('prod-123', { stock });

      expect(mockProductRepo.update.mock.calls[0][1].status).toBe(expected);
    });

    it.each([
      [0, 5, ProductStatus.PUBLISHED],
      [9, 0, ProductStatus.OUT_OF_STOCK],
    ])('ignores a stock of %i when the variants hold %i', async (stock, variantStock, status) => {
      const variants = [{ id: 'var-1', sku: 'V1', name: 'V1', price: 10, stock: variantStock }];
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, variants });
      mockProductRepo.update.mockResolvedValue(mockProduct);
      const expected = expect.objectContaining({ stock: variantStock, status });

      await productService.updateProduct('prod-123', { stock });
      expect(mockProductRepo.update).toHaveBeenLastCalledWith('prod-123', expected);
      await productService.updateProduct('prod-123', { stock, variants });
      expect(mockProductRepo.update).toHaveBeenLastCalledWith('prod-123', expected);
      await productService.createProduct({ name: 'New', price: 10, stock, variants });
      expect(mockProductRepo.create).toHaveBeenCalledWith(expected);
    });

    it('asks which variant to restock', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);

      await expect(productService.updateStock('prod-123', { stock: 75 })).rejects.toThrow(
        'has variants',
      );
      expect(mockProductRepo.updateStock).not.toHaveBeenCalled();
    });

    it('should update product stock', async () => {
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, variants: [] });
      mockProductRepo.updateStock.mockResolvedValue({
        ...mockProduct,
        stock: 75,
      });

      const updated = await productService.updateStock('prod-123', { stock: 75 });
      expect(updated.stock).toBe(75);
    });

    it('should delete product', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockProductRepo.delete.mockResolvedValue(true);

      await productService.deleteProduct('prod-123');
      expect(mockProductRepo.delete).toHaveBeenCalledWith('prod-123');
    });
  });
});
