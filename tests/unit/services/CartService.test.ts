import 'reflect-metadata';
import { CartService } from '../../../src/application/services/CartService';
import { ICartRepository } from '../../../src/application/interfaces/ICartRepository';
import { IProductRepository } from '../../../src/application/interfaces/IProductRepository';
import { NotFoundError, ValidationError } from '../../../src/shared/errors';
import { ICart } from '../../../src/domain/entities/Cart';
import { IProduct } from '../../../src/domain/entities/Product';
import { ProductStatus } from '../../../src/domain/enums/ProductStatus';

describe('CartService (Unit Tests)', () => {
  let cartService: CartService;
  let mockCartRepo: jest.Mocked<ICartRepository>;
  let mockProductRepo: jest.Mocked<IProductRepository>;

  const mockProduct: IProduct = {
    id: 'prod-123',
    name: 'Wireless Headphones',
    slug: 'wireless-headphones',
    sku: 'SKU-HEAD-01',
    price: 100,
    stock: 10,
    lowStockThreshold: 2,
    status: ProductStatus.PUBLISHED,
    tags: [],
    images: ['https://example.com/item.jpg'],
    variants: [
      {
        id: 'var-1',
        sku: 'SKU-HEAD-01-BLK',
        name: 'Black',
        price: 110,
        stock: 5,
      },
    ],
    averageRating: 0,
    reviewCount: 0,
    isFeatured: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const simpleProduct: IProduct = { ...mockProduct, variants: [] };

  const mockEmptyCart: ICart = {
    id: 'cart-123',
    userId: 'user-123',
    items: [],
    itemCount: 0,
    totalQuantity: 0,
    subtotal: 0,
    discount: 0,
    total: 0,
    couponCode: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockCartRepo = {
      findByUserId: jest.fn(),
      save: jest.fn().mockImplementation((cart) => Promise.resolve({ ...mockEmptyCart, ...cart })),
      clear: jest.fn().mockResolvedValue(true),
      delete: jest.fn().mockResolvedValue(true),
    };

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

    cartService = new CartService(mockCartRepo, mockProductRepo, {
      run: (operation) => operation(),
    });
  });

  describe('getCart', () => {
    it('should return existing cart if found', async () => {
      const existingCart: ICart = {
        ...mockEmptyCart,
        items: [
          {
            productId: 'prod-123',
            name: 'Wireless Headphones',
            sku: 'SKU-HEAD-01',
            price: 100,
            quantity: 2,
            itemTotal: 200,
          },
        ],
        itemCount: 1,
        totalQuantity: 2,
        subtotal: 200,
        total: 200,
      };
      mockCartRepo.findByUserId.mockResolvedValue(existingCart);

      const result = await cartService.getCart('user-123');
      expect(result).toEqual(existingCart);
    });

    it('should initialize and return empty cart if not found', async () => {
      mockCartRepo.findByUserId.mockResolvedValue(null);

      const result = await cartService.getCart('user-123');
      expect(result.userId).toBe('user-123');
      expect(result.items).toEqual([]);
      expect(mockCartRepo.save).toHaveBeenCalled();
    });
  });

  describe('addItem', () => {
    it('should add item to cart and calculate totals', async () => {
      mockProductRepo.findById.mockResolvedValue(simpleProduct);
      mockCartRepo.findByUserId.mockResolvedValue(null);

      const result = await cartService.addItem('user-123', {
        productId: 'prod-123',
        quantity: 2,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].quantity).toBe(2);
      expect(result.items[0].price).toBe(100);
      expect(result.items[0].itemTotal).toBe(200);
      expect(result.subtotal).toBe(200);
      expect(result.total).toBe(200);
      expect(result.totalQuantity).toBe(2);
      expect(result.itemCount).toBe(1);
    });

    it('should add variant item with variant pricing and stock', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockCartRepo.findByUserId.mockResolvedValue(null);

      const result = await cartService.addItem('user-123', {
        productId: 'prod-123',
        variantId: 'var-1',
        quantity: 1,
      });

      expect(result.items[0].name).toBe('Wireless Headphones - Black');
      expect(result.items[0].price).toBe(110);
      expect(result.items[0].itemTotal).toBe(110);
      expect(result.subtotal).toBe(110);
    });

    it('asks for a variant, because checkout rejects the product without one', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockCartRepo.findByUserId.mockResolvedValue(null);

      await expect(
        cartService.addItem('user-123', { productId: 'prod-123', quantity: 1 }),
      ).rejects.toThrow("Select a variant of 'Wireless Headphones'");
      expect(mockCartRepo.save).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError if product does not exist or inactive', async () => {
      mockProductRepo.findById.mockResolvedValue(null);

      await expect(
        cartService.addItem('user-123', { productId: 'unknown', quantity: 1 }),
      ).rejects.toThrow(NotFoundError);
    });

    it('should throw ValidationError if requested quantity exceeds available stock', async () => {
      mockProductRepo.findById.mockResolvedValue(simpleProduct);
      mockCartRepo.findByUserId.mockResolvedValue(null);

      await expect(
        cartService.addItem('user-123', { productId: 'prod-123', quantity: 20 }),
      ).rejects.toThrow(ValidationError);
    });

    it('should increment existing item in cart if already present', async () => {
      mockProductRepo.findById.mockResolvedValue(simpleProduct);
      const existingCart: ICart = {
        ...mockEmptyCart,
        items: [
          {
            productId: 'prod-123',
            name: 'Wireless Headphones',
            sku: 'SKU-HEAD-01',
            price: 100,
            quantity: 2,
            itemTotal: 200,
          },
        ],
        itemCount: 1,
        totalQuantity: 2,
        subtotal: 200,
        total: 200,
      };
      mockCartRepo.findByUserId.mockResolvedValue(existingCart);

      const result = await cartService.addItem('user-123', {
        productId: 'prod-123',
        quantity: 3,
      });

      expect(result.items[0].quantity).toBe(5);
      expect(result.items[0].itemTotal).toBe(500);
      expect(result.subtotal).toBe(500);
      expect(result.totalQuantity).toBe(5);
    });
  });

  it('holds at most 100 different items, and still accepts more of one of them', async () => {
    const items = Array.from({ length: 100 }, (_, index) => ({
      productId: `prod-${index}`,
      variantId: null,
      name: 'Item',
      sku: `SKU-${index}`,
      price: 1,
      quantity: 1,
      itemTotal: 1,
    }));
    mockCartRepo.findByUserId.mockResolvedValue({ ...mockEmptyCart, items });
    mockProductRepo.findById.mockResolvedValue(simpleProduct);

    await expect(
      cartService.addItem('user-123', { productId: 'prod-new', quantity: 1 }),
    ).rejects.toThrow(ValidationError);
    expect(mockCartRepo.save).not.toHaveBeenCalled();

    const cart = await cartService.addItem('user-123', { productId: 'prod-7', quantity: 1 });
    expect(cart.items).toHaveLength(100);
    expect(cart.items[7].quantity).toBe(2);
  });

  describe('updateItemQuantity', () => {
    it('should update item quantity and recalculate cart', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      const existingCart: ICart = {
        ...mockEmptyCart,
        items: [
          {
            productId: 'prod-123',
            name: 'Wireless Headphones',
            sku: 'SKU-HEAD-01',
            price: 100,
            quantity: 2,
            itemTotal: 200,
          },
        ],
        itemCount: 1,
        totalQuantity: 2,
        subtotal: 200,
        total: 200,
      };
      mockCartRepo.findByUserId.mockResolvedValue(existingCart);

      const result = await cartService.updateItemQuantity('user-123', 'prod-123', {
        quantity: 4,
      });

      expect(result.items[0].quantity).toBe(4);
      expect(result.items[0].itemTotal).toBe(400);
      expect(result.subtotal).toBe(400);
    });

    it('should remove item when quantity is updated to 0', async () => {
      const existingCart: ICart = {
        ...mockEmptyCart,
        items: [
          {
            productId: 'prod-123',
            name: 'Wireless Headphones',
            sku: 'SKU-HEAD-01',
            price: 100,
            quantity: 2,
            itemTotal: 200,
          },
        ],
        itemCount: 1,
        totalQuantity: 2,
        subtotal: 200,
        total: 200,
      };
      mockCartRepo.findByUserId.mockResolvedValue(existingCart);

      const result = await cartService.updateItemQuantity('user-123', 'prod-123', {
        quantity: 0,
      });

      expect(result.items).toHaveLength(0);
      expect(result.subtotal).toBe(0);
      expect(result.totalQuantity).toBe(0);
    });

    it('should throw ValidationError if updated quantity exceeds stock', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      const existingCart: ICart = {
        ...mockEmptyCart,
        items: [
          {
            productId: 'prod-123',
            name: 'Wireless Headphones',
            sku: 'SKU-HEAD-01',
            price: 100,
            quantity: 2,
            itemTotal: 200,
          },
        ],
        itemCount: 1,
        totalQuantity: 2,
        subtotal: 200,
        total: 200,
      };
      mockCartRepo.findByUserId.mockResolvedValue(existingCart);

      await expect(
        cartService.updateItemQuantity('user-123', 'prod-123', { quantity: 50 }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('removeItem', () => {
    it('should remove item from cart', async () => {
      const existingCart: ICart = {
        ...mockEmptyCart,
        items: [
          {
            productId: 'prod-123',
            name: 'Wireless Headphones',
            sku: 'SKU-HEAD-01',
            price: 100,
            quantity: 2,
            itemTotal: 200,
          },
        ],
        itemCount: 1,
        totalQuantity: 2,
        subtotal: 200,
        total: 200,
      };
      mockCartRepo.findByUserId.mockResolvedValue(existingCart);

      const result = await cartService.removeItem('user-123', 'prod-123');
      expect(result.items).toHaveLength(0);
      expect(result.subtotal).toBe(0);
    });

    it('should throw NotFoundError if item is not in cart', async () => {
      mockCartRepo.findByUserId.mockResolvedValue(mockEmptyCart);

      await expect(cartService.removeItem('user-123', 'prod-unknown')).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('clearCart', () => {
    it('should clear all items in cart', async () => {
      const result = await cartService.clearCart('user-123');
      expect(mockCartRepo.clear).toHaveBeenCalledWith('user-123');
      expect(result.items).toHaveLength(0);
      expect(result.subtotal).toBe(0);
    });
  });
});
