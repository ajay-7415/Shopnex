import { literalSearch } from '../../../shared/utils/literalSearch';
import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import {
  IProductRepository,
  LowStockProduct,
} from '../../../application/interfaces/IProductRepository';
import { IProduct } from '../../../domain/entities/Product';
import { ProductQueryDto } from '../../../application/dtos/product.dto';
import { ProductStatus, STOREFRONT_PRODUCT_STATUSES } from '../../../domain/enums/ProductStatus';
import { ProductModel, IProductDocument } from '../models/ProductModel';

const LOW_STOCK_FILTER = {
  $expr: { $lte: ['$stock', { $ifNull: ['$lowStockThreshold', 5] }] },
};

@injectable()
export class ProductRepository implements IProductRepository {
  private toEntity(doc: IProductDocument): IProduct {
    const json = doc.toJSON() as unknown as IProduct;
    json.id = doc._id.toString();
    json.categoryId = doc.categoryId ? doc.categoryId.toString() : null;

    if (doc.variants && Array.isArray(doc.variants)) {
      json.variants = doc.variants.map((v: any) => ({
        id: v._id ? v._id.toString() : v.id,
        sku: v.sku,
        name: v.name,
        price: v.price,
        compareAtPrice: v.compareAtPrice,
        stock: v.stock,
        attributes:
          v.attributes instanceof Map ? Object.fromEntries(v.attributes) : v.attributes || {},
        image: v.image,
      }));
    } else {
      json.variants = [];
    }

    if (doc.attributes instanceof Map) {
      json.attributes = Object.fromEntries(doc.attributes);
    }

    return json;
  }

  async create(data: Partial<IProduct>): Promise<IProduct> {
    const product = new ProductModel({
      name: data.name,
      slug: data.slug,
      sku: data.sku,
      description: data.description,
      shortDescription: data.shortDescription,
      price: data.price,
      compareAtPrice: data.compareAtPrice,
      costPrice: data.costPrice,
      stock: data.stock ?? 0,
      lowStockThreshold: data.lowStockThreshold ?? 5,
      status: data.status ?? ProductStatus.DRAFT,
      categoryId: data.categoryId ? new mongoose.Types.ObjectId(data.categoryId) : null,
      tags: data.tags || [],
      images: data.images || [],
      variants: data.variants || [],
      attributes: data.attributes || {},
      isFeatured: data.isFeatured ?? false,
      isActive: data.isActive ?? true,
      averageRating: data.averageRating ?? 0,
      reviewCount: data.reviewCount ?? 0,
    });

    const saved = await product.save();
    return this.toEntity(saved);
  }

  async findById(id: string): Promise<IProduct | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const product = await ProductModel.findById(id);
    return product ? this.toEntity(product) : null;
  }

  async findBySlug(slug: string): Promise<IProduct | null> {
    const product = await ProductModel.findOne({ slug: slug.toLowerCase() });
    return product ? this.toEntity(product) : null;
  }

  async findBySku(sku: string): Promise<IProduct | null> {
    const product = await ProductModel.findOne({ sku: sku.toUpperCase() });
    return product ? this.toEntity(product) : null;
  }

  async findAll(query: ProductQueryDto): Promise<{ products: IProduct[]; total: number }> {
    const filter: Record<string, any> = {};

    if (query.storefrontOnly) {
      const statuses = query.status
        ? STOREFRONT_PRODUCT_STATUSES.filter((status) => status === query.status)
        : STOREFRONT_PRODUCT_STATUSES;
      filter.status = { $in: statuses };
      filter.isActive = true;
    } else if (query.status) {
      filter.status = query.status;
    }

    if (!query.storefrontOnly && query.isActive !== undefined) {
      filter.isActive = query.isActive;
    }

    if (query.isFeatured !== undefined) {
      filter.isFeatured = query.isFeatured;
    }

    if (query.categoryId) {
      if (mongoose.Types.ObjectId.isValid(query.categoryId)) {
        filter.categoryId = new mongoose.Types.ObjectId(query.categoryId);
      }
    }

    if (query.inStock) {
      filter.stock = { $gt: 0 };
    }

    if (query.lowStockOnly) {
      Object.assign(filter, LOW_STOCK_FILTER);
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      filter.price = {};
      if (query.minPrice !== undefined) filter.price.$gte = query.minPrice;
      if (query.maxPrice !== undefined) filter.price.$lte = query.maxPrice;
    }

    if (query.tags) {
      const tagArray = Array.isArray(query.tags) ? query.tags : [query.tags];
      filter.tags = { $in: tagArray };
    }

    if (query.search) {
      const searchRegex = literalSearch(query.search);
      filter.$or = [
        { name: searchRegex },
        { description: searchRegex },
        { sku: searchRegex },
        { tags: searchRegex },
      ];
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, Math.min(100, query.limit || 20));
    const skip = (page - 1) * limit;

    const sortField = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
    const sort: Record<string, any> = { [sortField]: sortOrder };

    const [total, docs] = await Promise.all([
      ProductModel.countDocuments(filter),
      ProductModel.find(filter).sort(sort).skip(skip).limit(limit),
    ]);

    return {
      products: docs.map((d) => this.toEntity(d)),
      total,
    };
  }

  async findLowStock(): Promise<LowStockProduct[]> {
    const docs = await ProductModel.find({ isActive: true, ...LOW_STOCK_FILTER })
      .select('name sku stock lowStockThreshold price isActive')
      .sort({ _id: 1 })
      .lean();
    return docs.map(({ _id, ...product }) => ({ ...product, id: _id.toString() }));
  }

  async findFeatured(limit = 10): Promise<IProduct[]> {
    const docs = await ProductModel.find({
      isFeatured: true,
      status: ProductStatus.PUBLISHED,
      isActive: true,
    })
      .sort({ createdAt: -1 })
      .limit(limit);

    return docs.map((d) => this.toEntity(d));
  }

  async update(id: string, data: Partial<IProduct>): Promise<IProduct | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }

    const updateDoc: Record<string, any> = {};
    if (data.name !== undefined) updateDoc.name = data.name;
    if (data.slug !== undefined) updateDoc.slug = data.slug;
    if (data.sku !== undefined) updateDoc.sku = data.sku;
    if (data.description !== undefined) updateDoc.description = data.description;
    if (data.shortDescription !== undefined) updateDoc.shortDescription = data.shortDescription;
    if (data.price !== undefined) updateDoc.price = data.price;
    if (data.compareAtPrice !== undefined) updateDoc.compareAtPrice = data.compareAtPrice;
    if (data.costPrice !== undefined) updateDoc.costPrice = data.costPrice;
    if (data.stock !== undefined) updateDoc.stock = data.stock;
    if (data.lowStockThreshold !== undefined) updateDoc.lowStockThreshold = data.lowStockThreshold;
    if (data.status !== undefined) updateDoc.status = data.status;
    if (data.tags !== undefined) updateDoc.tags = data.tags;
    if (data.images !== undefined) updateDoc.images = data.images;
    if (data.variants !== undefined) {
      // Carts and orders refer to variants by id, so an update must not replace the ids.
      updateDoc.variants = data.variants.map(({ id: variantId, ...variant }) =>
        variantId ? { ...variant, _id: variantId } : variant,
      );
    }
    if (data.attributes !== undefined) updateDoc.attributes = data.attributes;
    if (data.isFeatured !== undefined) updateDoc.isFeatured = data.isFeatured;
    if (data.isActive !== undefined) updateDoc.isActive = data.isActive;

    if (data.categoryId !== undefined) {
      updateDoc.categoryId =
        data.categoryId && mongoose.Types.ObjectId.isValid(data.categoryId)
          ? new mongoose.Types.ObjectId(data.categoryId)
          : null;
    }

    const updated = await ProductModel.findByIdAndUpdate(id, { $set: updateDoc }, { new: true });
    return updated ? this.toEntity(updated) : null;
  }

  async delete(id: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return false;
    }
    const res = await ProductModel.findByIdAndDelete(id);
    return !!res;
  }

  async updateStock(
    id: string,
    newStock: number,
    variantId?: string,
    lowStockThreshold?: number,
  ): Promise<IProduct | null> {
    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      (variantId !== undefined && !mongoose.Types.ObjectId.isValid(variantId))
    ) {
      return null;
    }

    const variantObjectId = variantId ? new mongoose.Types.ObjectId(variantId) : undefined;
    const filter = {
      _id: new mongoose.Types.ObjectId(id),
      ...(variantObjectId && { 'variants._id': variantObjectId }),
    };
    const update: mongoose.PipelineStage[] = [];

    if (variantObjectId) {
      update.push({
        $set: {
          variants: {
            $map: {
              input: '$variants',
              as: 'variant',
              in: {
                $cond: [
                  { $eq: ['$$variant._id', variantObjectId] },
                  { $mergeObjects: ['$$variant', { stock: newStock }] },
                  '$$variant',
                ],
              },
            },
          },
        },
      });
    }

    update.push(
      {
        $set: {
          stock: variantObjectId ? { $sum: '$variants.stock' } : newStock,
          ...(lowStockThreshold !== undefined && { lowStockThreshold }),
        },
      },
      {
        $set: {
          status: {
            $cond: [
              { $in: ['$status', [ProductStatus.PUBLISHED, ProductStatus.OUT_OF_STOCK]] },
              {
                $cond: [
                  { $gt: ['$stock', 0] },
                  ProductStatus.PUBLISHED,
                  ProductStatus.OUT_OF_STOCK,
                ],
              },
              '$status',
            ],
          },
        },
      },
    );

    const updated = await ProductModel.findOneAndUpdate(filter, update, {
      new: true,
      updatePipeline: true,
    });
    return updated ? this.toEntity(updated) : null;
  }

  async existsBySlug(slug: string, excludeId?: string): Promise<boolean> {
    const filter: Record<string, any> = { slug: slug.toLowerCase() };
    if (excludeId && mongoose.Types.ObjectId.isValid(excludeId)) {
      filter._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
    }
    const count = await ProductModel.countDocuments(filter);
    return count > 0;
  }

  async existsBySku(sku: string, excludeId?: string): Promise<boolean> {
    const filter: Record<string, any> = { sku: sku.toUpperCase() };
    if (excludeId && mongoose.Types.ObjectId.isValid(excludeId)) {
      filter._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
    }
    const count = await ProductModel.countDocuments(filter);
    return count > 0;
  }
}
