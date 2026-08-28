export interface AddToCartDto {
  productId: string;
  variantId?: string;
  quantity: number;
}

export interface UpdateCartItemQuantityDto {
  quantity: number;
  variantId?: string;
}

export interface CartResponseDto {
  id: string;
  userId: string;
  items: {
    productId: string;
    variantId?: string | null;
    name: string;
    sku: string;
    price: number;
    quantity: number;
    image?: string;
    attributes?: Record<string, string>;
    itemTotal: number;
  }[];
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  discount: number;
  total: number;
  couponCode?: string | null;
  createdAt: Date;
  updatedAt: Date;
}
