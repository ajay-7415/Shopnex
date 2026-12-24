import { inject, injectable } from 'tsyringe';
import { ICartRepository } from '../interfaces/ICartRepository';
import { IProductRepository } from '../interfaces/IProductRepository';
import { ITransactionRunner } from '../interfaces/ITransactionRunner';
import { CONSTANTS } from '../../config/constants';
import { ICart, ICartItem } from '../../domain/entities/Cart';
import { AddToCartDto, UpdateCartItemQuantityDto } from '../dtos/cart.dto';
import { NotFoundError, ValidationError } from '../../shared/errors';
import { ProductStatus } from '../../domain/enums/ProductStatus';

@injectable()
export class CartService {
  constructor(
    @inject('ICartRepository') private cartRepository: ICartRepository,
    @inject('IProductRepository') private productRepository: IProductRepository,
    @inject('ITransactionRunner') private transactions: ITransactionRunner,
  ) {}

  private recalculateCart(cart: Partial<ICart> & { items: ICartItem[] }): void {
    cart.items = cart.items || [];
    cart.itemCount = cart.items.length;
    cart.totalQuantity = cart.items.reduce((sum, item) => sum + item.quantity, 0);
    cart.subtotal = Number(cart.items.reduce((sum, item) => sum + item.itemTotal, 0).toFixed(2));
    const discount = cart.discount || 0;
    cart.total = Number(Math.max(0, cart.subtotal - discount).toFixed(2));
  }

  async getCart(userId: string): Promise<ICart> {
    const existing = await this.cartRepository.findByUserId(userId);
    if (existing) {
      return existing;
    }

    // Look again inside the transaction: another request may have just filled the cart.
    return this.transactions.run(
      async () =>
        (await this.cartRepository.findByUserId(userId)) ??
        this.cartRepository.save({
          userId,
          items: [],
          itemCount: 0,
          totalQuantity: 0,
          subtotal: 0,
          discount: 0,
          total: 0,
          couponCode: null,
        }),
    );
  }

  // Each change reads the cart and writes it back whole. The transaction retries
  // when another request changed it in between, so neither change is lost.
  async addItem(userId: string, dto: AddToCartDto): Promise<ICart> {
    return this.transactions.run(() => this.addItemOnce(userId, dto));
  }

  private async addItemOnce(userId: string, dto: AddToCartDto): Promise<ICart> {
    if (dto.quantity < 1) {
      throw new ValidationError('Quantity must be at least 1');
    }

    const product = await this.productRepository.findById(dto.productId);
    if (!product || !product.isActive || product.status !== ProductStatus.PUBLISHED) {
      throw new NotFoundError('Product is not available for purchase');
    }

    let itemName = product.name;
    let itemSku = product.sku;
    let itemPrice = product.price;
    let availableStock = product.stock;
    let itemImage = product.images && product.images.length > 0 ? product.images[0] : undefined;
    let itemAttributes: Record<string, string> = product.attributes || {};

    if (dto.variantId) {
      const variant = (product.variants || []).find(
        (v) => v.id === dto.variantId || (v as any)._id === dto.variantId,
      );
      if (!variant) {
        throw new NotFoundError('Selected product variant was not found');
      }
      itemName = `${product.name} - ${variant.name}`;
      itemSku = variant.sku;
      itemPrice = variant.price;
      availableStock = variant.stock;
      if (variant.image) itemImage = variant.image;
      if (variant.attributes) itemAttributes = variant.attributes;
    } else if (product.variants?.length) {
      // Checkout requires a variant, so without one this item could never be ordered.
      throw new ValidationError(`Select a variant of '${product.name}'`);
    }

    let cart = await this.cartRepository.findByUserId(userId);
    if (!cart) {
      cart = {
        id: '',
        userId,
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
    }

    const existingIndex = cart.items.findIndex(
      (i) =>
        i.productId === dto.productId &&
        ((!i.variantId && !dto.variantId) || i.variantId === dto.variantId),
    );

    const currentQtyInCart = existingIndex > -1 ? cart.items[existingIndex].quantity : 0;
    const finalQuantity = currentQtyInCart + dto.quantity;

    if (finalQuantity > availableStock) {
      throw new ValidationError(
        `Cannot add ${dto.quantity} item(s). Only ${availableStock} in stock (${currentQtyInCart} already in cart).`,
      );
    }

    const itemTotal = Number((itemPrice * finalQuantity).toFixed(2));

    if (existingIndex > -1) {
      cart.items[existingIndex].quantity = finalQuantity;
      cart.items[existingIndex].price = itemPrice;
      cart.items[existingIndex].itemTotal = itemTotal;
    } else {
      if (cart.items.length >= CONSTANTS.MAX_ORDER_ITEMS) {
        throw new ValidationError(
          `A cart can hold at most ${CONSTANTS.MAX_ORDER_ITEMS} different items`,
        );
      }
      cart.items.push({
        productId: dto.productId,
        variantId: dto.variantId || null,
        name: itemName,
        sku: itemSku,
        price: itemPrice,
        quantity: dto.quantity,
        image: itemImage,
        attributes: itemAttributes,
        itemTotal: Number((itemPrice * dto.quantity).toFixed(2)),
      });
    }

    this.recalculateCart(cart);
    return this.cartRepository.save(cart);
  }

  async updateItemQuantity(
    userId: string,
    productId: string,
    dto: UpdateCartItemQuantityDto,
  ): Promise<ICart> {
    return this.transactions.run(() => this.updateItemQuantityOnce(userId, productId, dto));
  }

  private async updateItemQuantityOnce(
    userId: string,
    productId: string,
    dto: UpdateCartItemQuantityDto,
  ): Promise<ICart> {
    const cart = await this.cartRepository.findByUserId(userId);
    if (!cart || cart.items.length === 0) {
      throw new NotFoundError('Cart is empty');
    }

    const itemIndex = cart.items.findIndex(
      (i) =>
        i.productId === productId &&
        ((!i.variantId && !dto.variantId) || i.variantId === dto.variantId),
    );

    if (itemIndex === -1) {
      throw new NotFoundError('Item not found in cart');
    }

    if (dto.quantity <= 0) {
      cart.items.splice(itemIndex, 1);
      this.recalculateCart(cart);
      return this.cartRepository.save(cart);
    }

    // Verify stock
    const product = await this.productRepository.findById(productId);
    if (!product || !product.isActive || product.status !== ProductStatus.PUBLISHED) {
      throw new ValidationError('Product is no longer available');
    }

    let availableStock = product.stock;
    if (dto.variantId) {
      const variant = (product.variants || []).find(
        (v) => v.id === dto.variantId || (v as any)._id === dto.variantId,
      );
      if (!variant) {
        throw new NotFoundError('Product variant not found');
      }
      availableStock = variant.stock;
    }

    if (dto.quantity > availableStock) {
      throw new ValidationError(
        `Requested quantity ${dto.quantity} exceeds available stock of ${availableStock}.`,
      );
    }

    cart.items[itemIndex].quantity = dto.quantity;
    cart.items[itemIndex].itemTotal = Number(
      (cart.items[itemIndex].price * dto.quantity).toFixed(2),
    );

    this.recalculateCart(cart);
    return this.cartRepository.save(cart);
  }

  async removeItem(userId: string, productId: string, variantId?: string): Promise<ICart> {
    return this.transactions.run(() => this.removeItemOnce(userId, productId, variantId));
  }

  private async removeItemOnce(
    userId: string,
    productId: string,
    variantId?: string,
  ): Promise<ICart> {
    const cart = await this.cartRepository.findByUserId(userId);
    if (!cart) {
      throw new NotFoundError('Cart is empty');
    }

    const initialLength = cart.items.length;
    cart.items = cart.items.filter(
      (i) =>
        !(i.productId === productId && ((!i.variantId && !variantId) || i.variantId === variantId)),
    );

    if (cart.items.length === initialLength) {
      throw new NotFoundError('Item not found in cart');
    }

    this.recalculateCart(cart);
    return this.cartRepository.save(cart);
  }

  async clearCart(userId: string): Promise<ICart> {
    await this.cartRepository.clear(userId);
    return {
      id: '',
      userId,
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
  }
}
