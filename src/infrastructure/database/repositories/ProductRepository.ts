import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import {
  IProductRepository,
  LowStockProduct,
} from '../../../application/interfaces/IProductRepository';
import { IProduct, IProductVariant } from '../../../domain/entities/Product';
import { ProductQueryDto } from '../../../application/dtos/product.dto';
import { ProductStatus } from '../../../domain/enums/ProductStatus';
import { ProductModel } from '../models/ProductModel';
import { buildProductFilter, LOW_STOCK_FILTER } from './productFilter';

/** Fields that an update stores exactly as given. */
const PLAIN_FIELDS = [
  'name',
  'slug',
  'sku',
  'description',
  'shortDescription',
  'price',
  'compareAtPrice',
  'costPrice',
  'stock',
  'lowStockThreshold',
  'status',
  'tags',
  'images',
  'attributes',
  'isFeatured',
  'isActive',
  'averageRating',
  'reviewCount',
] as const;

/** A product as MongoDB returns it, without a Mongoose document around it. */
type ProductRecord = Omit<IProduct, 'id' | 'categoryId' | 'variants'> & {
  _id: mongoose.Types.ObjectId;
  __v?: number;
  categoryId?: mongoose.Types.ObjectId | null;
  variants?: (Omit<IProductVariant, 'id'> & { _id: mongoose.Types.ObjectId })[];
};

/**
 * Reads skip Mongoose documents: building one for each product and variant took most of
 * the CPU time of a product list. Records older than a field get its default here.
 */
function toEntity(product: ProductRecord): IProduct {
  const { _id, ...record } = product;
  delete record.__v;
  return {
    ...record,
    id: _id.toString(),
    categoryId: record.categoryId?.toString() ?? null,
    lowStockThreshold: record.lowStockThreshold ?? 5,
    tags: record.tags ?? [],
    images: record.images ?? [],
    attributes: record.attributes ?? {},
    averageRating: record.averageRating ?? 0,
    reviewCount: record.reviewCount ?? 0,
    isFeatured: record.isFeatured ?? false,
    isActive: record.isActive ?? true,
    status: record.status ?? ProductStatus.DRAFT,
    variants: (record.variants ?? []).map(({ _id: variantId, ...variant }) => ({
      ...variant,
      id: variantId.toString(),
      attributes: variant.attributes ?? {},
    })),
  };
}

@injectable()
export class ProductRepository implements IProductRepository {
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
    return toEntity(saved.toObject<ProductRecord>({ flattenMaps: true }));
  }

  async findById(id: string): Promise<IProduct | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const product = await ProductModel.findById(id).lean<ProductRecord>();
    return product ? toEntity(product) : null;
  }

  async findBySlug(slug: string): Promise<IProduct | null> {
    const product = await ProductModel.findOne({
      slug: slug.toLowerCase(),
    }).lean<ProductRecord>();
    return product ? toEntity(product) : null;
  }

  async findBySku(sku: string): Promise<IProduct | null> {
    const product = await ProductModel.findOne({
      sku: sku.toUpperCase(),
    }).lean<ProductRecord>();
    return product ? toEntity(product) : null;
  }

  async findAll(
    query: ProductQueryDto,
    reuseTotal?: (count: () => Promise<number>) => Promise<number>,
  ): Promise<{ products: IProduct[]; total: number }> {
    const filter = buildProductFilter(query);
    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, Math.min(100, query.limit || 20));
    const skip = (page - 1) * limit;

    const sortField = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
    const sort: Record<string, any> = { [sortField]: sortOrder };

    const findPage = () =>
      ProductModel.find(filter).sort(sort).skip(skip).limit(limit).lean<ProductRecord[]>();

    const count = () => ProductModel.countDocuments(filter);
    const countMatches = () => (reuseTotal ? reuseTotal(count) : count());

    let docs: ProductRecord[];
    let total: number;
    if (query.search) {
      // A text search reads every product, and counting reads them all again. The last
      // page of results already tells how many there are.
      docs = await findPage();
      const isLastPage = docs.length < limit && (docs.length > 0 || page === 1);
      total = isLastPage ? skip + docs.length : await countMatches();
    } else {
      [docs, total] = await Promise.all([findPage(), countMatches()]);
    }

    return {
      products: docs.map(toEntity),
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
      .limit(limit)
      .lean<ProductRecord[]>();

    return docs.map(toEntity);
  }

  async update(id: string, data: Partial<IProduct>): Promise<IProduct | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }

    const updateDoc: Record<string, any> = {};
    const cleared: Record<string, 1> = {};
    for (const field of PLAIN_FIELDS) {
      if (data[field] === null) cleared[field] = 1;
      else if (data[field] !== undefined) updateDoc[field] = data[field];
    }
    if (data.variants !== undefined) {
      // Carts and orders refer to variants by id, so an update must not replace the ids.
      updateDoc.variants = data.variants.map(({ id: variantId, ...variant }) =>
        variantId ? { ...variant, _id: variantId } : variant,
      );
    }
    if (data.categoryId !== undefined) {
      updateDoc.categoryId =
        data.categoryId && mongoose.Types.ObjectId.isValid(data.categoryId)
          ? new mongoose.Types.ObjectId(data.categoryId)
          : null;
    }

    const updated = await ProductModel.findByIdAndUpdate(
      id,
      { $set: updateDoc, $unset: cleared },
      { returnDocument: 'after' },
    ).lean<ProductRecord>();
    return updated ? toEntity(updated) : null;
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
          // With variants, the total is always their sum, whichever stock was set.
          stock: {
            $cond: [
              { $gt: [{ $size: { $ifNull: ['$variants', []] } }, 0] },
              { $sum: '$variants.stock' },
              newStock,
            ],
          },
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
      returnDocument: 'after',
      updatePipeline: true,
    }).lean<ProductRecord>();
    return updated ? toEntity(updated) : null;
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
