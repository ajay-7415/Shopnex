export interface ICartItem {
  id?: string;
  productId: string;
  variantId?: string | null;
  name: string;
  sku: string;
  price: number;
  quantity: number;
  image?: string;
  attributes?: Record<string, string>;
  itemTotal: number;
}

export interface ICart {
  id: string;
  userId: string;
  items: ICartItem[];
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  discount: number;
  total: number;
  couponCode?: string | null;
  createdAt: Date;
  updatedAt: Date;
}
