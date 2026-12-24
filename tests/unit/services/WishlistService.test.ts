import 'reflect-metadata';
import { WishlistService } from '../../../src/application/services/WishlistService';
import { IWishlistRepository } from '../../../src/application/interfaces/IWishlistRepository';
import { IProductRepository } from '../../../src/application/interfaces/IProductRepository';
import { CartService } from '../../../src/application/services/CartService';
import { ProductStatus } from '../../../src/domain/enums/ProductStatus';
import { IProduct } from '../../../src/domain/entities/Product';
import { NotFoundError } from '../../../src/shared/errors';

describe('WishlistService (Unit Tests)', () => {
  let wishlistService: WishlistService;
  let mockWishlistRepo: jest.Mocked<IWishlistRepository>;
  let mockProductRepo: jest.Mocked<IProductRepository>;
  let mockCartService: jest.Mocked<CartService>;

  const userId = 'user-123';
  const productId = 'prod-123';

  const mockProduct: IProduct = {
    id: productId,
    name: 'Running Shoes',
    slug: 'running-shoes',
    sku: 'SKU-SHOES',
    price: 120,
    stock: 25,
    lowStockThreshold: 3,
    status: ProductStatus.PUBLISHED,
    tags: ['footwear', 'sports'],
    images: ['https://example.com/shoes.jpg'],
    variants: [],
    averageRating: 4.8,
    reviewCount: 10,
    isFeatured: true,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPopulatedWishlist = {
    id: 'wish-123',
    userId,
    items: [
      {
        product: mockProduct,
        addedAt: new Date(),
      },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockWishlistRepo = {
      findByUserId: jest.fn(),
      findPopulatedByUserId: jest.fn(),
      addItem: jest.fn(),
      removeItem: jest.fn(),
      clear: jest.fn(),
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

    mockCartService = {
      addItem: jest.fn(),
    } as any;

    wishlistService = new WishlistService(mockWishlistRepo, mockProductRepo, mockCartService);
  });

  describe('getWishlist', () => {
    it('should return populated wishlist', async () => {
      mockWishlistRepo.findPopulatedByUserId.mockResolvedValue(mockPopulatedWishlist);

      const result = await wishlistService.getWishlist(userId);

      expect(result.userId).toBe(userId);
      expect(result.itemCount).toBe(1);
      expect(result.items[0].productId).toBe(productId);
      expect(result.items[0].product?.name).toBe('Running Shoes');
    });

    it('should return empty wishlist if not created yet', async () => {
      mockWishlistRepo.findPopulatedByUserId.mockResolvedValue(null);

      const result = await wishlistService.getWishlist(userId);

      expect(result.userId).toBe(userId);
      expect(result.itemCount).toBe(0);
      expect(result.items).toHaveLength(0);
    });
  });

  describe('addToWishlist', () => {
    it('should add existing product to wishlist and return updated list', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockWishlistRepo.addItem.mockResolvedValue({
        id: 'wish-123',
        userId,
        items: [{ productId, addedAt: new Date() }],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      mockWishlistRepo.findPopulatedByUserId.mockResolvedValue(mockPopulatedWishlist);

      const result = await wishlistService.addToWishlist(userId, productId);

      expect(result.itemCount).toBe(1);
      expect(mockWishlistRepo.addItem).toHaveBeenCalledWith(userId, productId);
    });

    it('should throw NotFoundError if product does not exist', async () => {
      mockProductRepo.findById.mockResolvedValue(null);

      await expect(wishlistService.addToWishlist(userId, 'non-existent-product')).rejects.toThrow(
        NotFoundError,
      );
    });

    it.each([
      ['a draft', { status: ProductStatus.DRAFT }],
      ['an archived product', { status: ProductStatus.ARCHIVED }],
      ['an inactive product', { isActive: false }],
    ])('treats %s as missing, so its details stay private', async (_name, hidden) => {
      mockProductRepo.findById.mockResolvedValue({ ...mockProduct, ...hidden });

      await expect(wishlistService.addToWishlist(userId, productId)).rejects.toThrow(NotFoundError);
      expect(mockWishlistRepo.addItem).not.toHaveBeenCalled();
    });

    it('accepts a product that is out of stock', async () => {
      mockProductRepo.findById.mockResolvedValue({
        ...mockProduct,
        status: ProductStatus.OUT_OF_STOCK,
      });

      await wishlistService.addToWishlist(userId, productId);
      expect(mockWishlistRepo.addItem).toHaveBeenCalledWith(userId, productId);
    });
  });

  describe('removeFromWishlist', () => {
    it('should remove product from wishlist', async () => {
      mockWishlistRepo.removeItem.mockResolvedValue({
        id: 'wish-123',
        userId,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      mockWishlistRepo.findPopulatedByUserId.mockResolvedValue({
        ...mockPopulatedWishlist,
        items: [],
      });

      const result = await wishlistService.removeFromWishlist(userId, productId);

      expect(result.itemCount).toBe(0);
      expect(mockWishlistRepo.removeItem).toHaveBeenCalledWith(userId, productId);
    });
  });

  describe('moveToCart', () => {
    it('should add item to cart and remove from wishlist', async () => {
      mockProductRepo.findById.mockResolvedValue(mockProduct);
      mockCartService.addItem.mockResolvedValue({
        id: 'cart-123',
        userId,
        items: [],
        itemCount: 1,
        totalQuantity: 1,
        subtotal: 120,
        discount: 0,
        total: 120,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as any);
      mockWishlistRepo.removeItem.mockResolvedValue({
        id: 'wish-123',
        userId,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      mockWishlistRepo.findPopulatedByUserId.mockResolvedValue({
        ...mockPopulatedWishlist,
        items: [],
      });

      const result = await wishlistService.moveToCart(userId, productId);

      expect(mockCartService.addItem).toHaveBeenCalledWith(userId, {
        productId,
        quantity: 1,
      });
      expect(mockWishlistRepo.removeItem).toHaveBeenCalledWith(userId, productId);
      expect(result.wishlist.itemCount).toBe(0);
      expect(result.cart.id).toBe('cart-123');
    });

    it('should throw NotFoundError if product does not exist when moving to cart', async () => {
      mockProductRepo.findById.mockResolvedValue(null);

      await expect(wishlistService.moveToCart(userId, 'invalid-product')).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('clearWishlist', () => {
    it('should clear all items in user wishlist', async () => {
      mockWishlistRepo.clear.mockResolvedValue(true);

      const result = await wishlistService.clearWishlist(userId);

      expect(result).toBe(true);
      expect(mockWishlistRepo.clear).toHaveBeenCalledWith(userId);
    });
  });
});
