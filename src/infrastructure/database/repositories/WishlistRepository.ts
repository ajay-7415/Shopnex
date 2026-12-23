import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import { IWishlistRepository } from '../../../application/interfaces/IWishlistRepository';
import { IWishlist } from '../../../domain/entities/Wishlist';
import { ProductModel } from '../models/ProductModel';
import { WishlistModel } from '../models/WishlistModel';

@injectable()
export class WishlistRepository implements IWishlistRepository {
  async findByUserId(userId: string): Promise<IWishlist | null> {
    const doc = await WishlistModel.findOne({
      userId: new mongoose.Types.ObjectId(userId),
    }).lean();

    if (!doc) return null;
    return this.mapToEntity(doc);
  }

  async findPopulatedByUserId(userId: string): Promise<any | null> {
    const doc = await WishlistModel.findOne({
      userId: new mongoose.Types.ObjectId(userId),
    }).lean();
    if (!doc) return null;

    // Not populate(), which drops the id of a deleted product, leaving no way to remove it.
    const products = await ProductModel.find({
      _id: { $in: doc.items.map((item) => item.productId) },
    })
      .select('name slug price images stock status')
      .lean();
    const productsById = new Map(products.map((product) => [product._id.toString(), product]));

    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      items: (doc.items || []).map((item: any) => ({
        productId: item.productId.toString(),
        product: productsById.get(item.productId.toString()) ?? null,
        addedAt: item.addedAt,
      })),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  async addItem(userId: string, productId: string): Promise<IWishlist> {
    const userObjId = new mongoose.Types.ObjectId(userId);
    const prodObjId = new mongoose.Types.ObjectId(productId);

    let doc = await WishlistModel.findOne({ userId: userObjId });
    if (!doc) {
      doc = await WishlistModel.create({
        userId: userObjId,
        items: [{ productId: prodObjId, addedAt: new Date() }],
      });
      return this.mapToEntity(doc.toJSON());
    }

    const exists = doc.items.some((item: any) => item.productId.toString() === productId);

    if (!exists) {
      doc.items.push({ productId: prodObjId, addedAt: new Date() } as any);
      await doc.save();
    }

    return this.mapToEntity(doc.toJSON());
  }

  async removeItem(userId: string, productId: string): Promise<IWishlist> {
    const userObjId = new mongoose.Types.ObjectId(userId);
    const prodObjId = new mongoose.Types.ObjectId(productId);

    const doc = await WishlistModel.findOneAndUpdate(
      { userId: userObjId },
      { $pull: { items: { productId: prodObjId } } },
      { returnDocument: 'after', upsert: true },
    ).lean();

    return this.mapToEntity(doc);
  }

  async clear(userId: string): Promise<boolean> {
    const userObjId = new mongoose.Types.ObjectId(userId);
    const result = await WishlistModel.updateOne(
      { userId: userObjId },
      { $set: { items: [] } },
      { upsert: true },
    );

    return result.acknowledged;
  }

  private mapToEntity(doc: any): IWishlist {
    return {
      id: doc._id ? doc._id.toString() : doc.id,
      userId: doc.userId ? doc.userId.toString() : '',
      items: (doc.items || []).map((item: any) => ({
        productId: item.productId ? item.productId.toString() : '',
        addedAt: item.addedAt || new Date(),
      })),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
