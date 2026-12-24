import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import { ICartRepository } from '../../../application/interfaces/ICartRepository';
import { ICart, ICartItem } from '../../../domain/entities/Cart';
import { CartModel, ICartDocument } from '../models/CartModel';

@injectable()
export class CartRepository implements ICartRepository {
  private toEntity(doc: ICartDocument): ICart {
    const json = doc.toJSON() as unknown as ICart;
    json.id = doc._id.toString();
    json.userId = doc.userId ? doc.userId.toString() : '';

    if (doc.items && Array.isArray(doc.items)) {
      json.items = doc.items.map((item: any): ICartItem => ({
        id: item._id ? item._id.toString() : item.id,
        productId: item.productId
          ? item.productId._id
            ? item.productId._id.toString()
            : item.productId.toString()
          : '',
        variantId: item.variantId
          ? item.variantId._id
            ? item.variantId._id.toString()
            : item.variantId.toString()
          : null,
        name: item.name,
        sku: item.sku,
        price: item.price,
        quantity: item.quantity,
        image: item.image,
        attributes:
          item.attributes instanceof Map
            ? Object.fromEntries(item.attributes)
            : item.attributes || {},
        itemTotal: item.itemTotal,
      }));
    } else {
      json.items = [];
    }

    return json;
  }

  async findByUserId(userId: string): Promise<ICart | null> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return null;
    }
    const cart = await CartModel.findOne({ userId: new mongoose.Types.ObjectId(userId) });
    return cart ? this.toEntity(cart) : null;
  }

  async save(data: Partial<ICart> & { userId: string }): Promise<ICart> {
    const userIdObj = new mongoose.Types.ObjectId(data.userId);

    const itemsFormatted = (data.items || []).map((item) => ({
      productId: new mongoose.Types.ObjectId(item.productId),
      variantId:
        item.variantId && mongoose.Types.ObjectId.isValid(item.variantId)
          ? new mongoose.Types.ObjectId(item.variantId)
          : null,
      name: item.name,
      sku: item.sku,
      price: item.price,
      quantity: item.quantity,
      image: item.image,
      attributes: item.attributes || {},
      itemTotal: item.itemTotal,
    }));

    const updateDoc = {
      userId: userIdObj,
      items: itemsFormatted,
      itemCount: itemsFormatted.length,
      totalQuantity: itemsFormatted.reduce((acc, curr) => acc + curr.quantity, 0),
      subtotal: data.subtotal ?? itemsFormatted.reduce((acc, curr) => acc + curr.itemTotal, 0),
      discount: data.discount ?? 0,
      total: data.total ?? Math.max(0, (data.subtotal ?? 0) - (data.discount ?? 0)),
      couponCode: data.couponCode ?? null,
    };

    const updated = await CartModel.findOneAndUpdate(
      { userId: userIdObj },
      { $set: updateDoc },
      { returnDocument: 'after', upsert: true },
    );

    return this.toEntity(updated);
  }

  async clear(userId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return false;
    }
    const res = await CartModel.findOneAndUpdate(
      { userId: new mongoose.Types.ObjectId(userId) },
      {
        $set: {
          items: [],
          itemCount: 0,
          totalQuantity: 0,
          subtotal: 0,
          discount: 0,
          total: 0,
          couponCode: null,
        },
      },
    );
    return !!res;
  }

  async delete(userId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return false;
    }
    const res = await CartModel.findOneAndDelete({ userId: new mongoose.Types.ObjectId(userId) });
    return !!res;
  }
}
