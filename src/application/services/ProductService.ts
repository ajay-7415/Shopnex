import { injectable, inject } from 'tsyringe';
import { ICacheService } from '../interfaces/ICacheService';
import { IProductRepository } from '../interfaces/IProductRepository';
import { ITransactionRunner } from '../interfaces/ITransactionRunner';
import { ICategoryRepository } from '../interfaces/ICategoryRepository';
import { IProduct, IProductVariant } from '../../domain/entities/Product';
import { assignVariantSkus } from '../../domain/services/variantSkus';
import { assertCanSetTotalStock, totalStock } from '../../domain/services/variantStock';
import { ProductStatus, STOREFRONT_PRODUCT_STATUSES } from '../../domain/enums/ProductStatus';
import {
  CreateProductDto,
  UpdateProductDto,
  ProductQueryDto,
  UpdateStockDto,
} from '../dtos/product.dto';
import { NotFoundError, ConflictError } from '../../shared/errors';
import { toSlug } from '../../shared/utils/slugify';
import { parsePagination, buildPaginationMeta } from '../../shared/utils/pagination';

/** How long the number of products may be out of date. Matches how long clients keep a list. */
const TOTAL_TTL_SECONDS = 30;
/** Query options for which that number is shared. Any other option makes a list its own. */
const UNFILTERED_OPTIONS = new Set([
  'page',
  'limit',
  'sortBy',
  'sortOrder',
  'storefrontOnly',
  'inStock',
]);

@injectable()
export class ProductService {
  constructor(
    @inject('IProductRepository')
    private readonly productRepository: IProductRepository,
    @inject('ICategoryRepository')
    private readonly categoryRepository: ICategoryRepository,
    @inject('ITransactionRunner')
    private readonly transactions: ITransactionRunner,
    @inject('ICacheService')
    private readonly cache: Pick<ICacheService, 'getOrLoad'>,
  ) {}

  async createProduct(dto: CreateProductDto): Promise<IProduct> {
    if (dto.categoryId) {
      const category = await this.categoryRepository.findById(dto.categoryId);
      if (!category) {
        throw new NotFoundError('Category');
      }
    }

    let slug = dto.slug ? toSlug(dto.slug) : toSlug(dto.name);
    if (!slug) {
      slug = `prod-${Date.now()}`;
    }

    const slugExists = await this.productRepository.existsBySlug(slug);
    if (slugExists) {
      if (dto.slug) {
        throw new ConflictError(`Product with slug '${slug}' already exists`);
      }
      slug = `${slug}-${Math.random().toString(36).substring(2, 7)}`;
    }

    let sku = dto.sku
      ? dto.sku.trim().toUpperCase()
      : `SKU-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
    const skuExists = await this.productRepository.existsBySku(sku);
    if (skuExists) {
      if (dto.sku) {
        throw new ConflictError(`Product with SKU '${sku}' already exists`);
      }
      sku = `${sku}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
    }

    const variantSkus = assignVariantSkus(
      sku,
      (dto.variants || []).map((v) => v.sku),
    );
    const variants: IProductVariant[] = (dto.variants || []).map((v, i) => ({
      sku: variantSkus[i],
      name: v.name,
      price: v.price,
      compareAtPrice: v.compareAtPrice,
      stock: v.stock,
      attributes: v.attributes || {},
      image: v.image,
    }));

    const stock = totalStock(variants, dto.stock ?? 0);
    const status = dto.status || (stock > 0 ? ProductStatus.PUBLISHED : ProductStatus.OUT_OF_STOCK);

    return this.productRepository.create({
      name: dto.name,
      slug,
      sku,
      description: dto.description,
      shortDescription: dto.shortDescription,
      price: dto.price,
      compareAtPrice: dto.compareAtPrice,
      costPrice: dto.costPrice,
      stock,
      lowStockThreshold: dto.lowStockThreshold ?? 5,
      status,
      categoryId: dto.categoryId || null,
      tags: dto.tags || [],
      images: dto.images || [],
      variants,
      attributes: dto.attributes || {},
      isFeatured: dto.isFeatured ?? false,
      isActive: dto.isActive ?? true,
      averageRating: 0,
      reviewCount: 0,
    });
  }

  async getProductById(id: string): Promise<IProduct> {
    const product = await this.productRepository.findById(id);
    if (!product) {
      throw new NotFoundError('Product');
    }
    return product;
  }

  async getProductBySlug(slug: string): Promise<IProduct> {
    const product = await this.productRepository.findBySlug(slug);
    if (!product) {
      throw new NotFoundError('Product');
    }
    return product;
  }

  async listProducts(query: ProductQueryDto) {
    const pagination = parsePagination({ page: query.page, limit: query.limit });
    const { products, total } = await this.productRepository.findAll(
      { ...query, page: pagination.page, limit: pagination.limit },
      this.sharedTotal(query),
    );

    return {
      products,
      meta: buildPaginationMeta(pagination.page, pagination.limit, total),
    };
  }

  /**
   * Counting the whole storefront takes far longer than reading one page of it, and every
   * visitor who browses without filters needs the same number. Other filters match fewer
   * products and have too many combinations to keep.
   */
  private sharedTotal(
    query: ProductQueryDto,
  ): ((count: () => Promise<number>) => Promise<number>) | undefined {
    const { storefrontOnly, inStock } = query;
    const isFiltered = Object.entries(query).some(
      ([name, value]) => value !== undefined && !UNFILTERED_OPTIONS.has(name),
    );
    if (!storefrontOnly || isFiltered) return undefined;

    const key = `products:total:${inStock ? 'in-stock' : 'all'}`;
    return (count) => this.cache.getOrLoad(key, TOTAL_TTL_SECONDS, count);
  }

  async getFeaturedProducts(limit = 10): Promise<IProduct[]> {
    return this.productRepository.findFeatured(parsePagination({ limit }).limit);
  }

  async updateProduct(id: string, dto: UpdateProductDto): Promise<IProduct> {
    // Kept variant stock is read and written back, so retry if a sale changes it meanwhile.
    return this.transactions.run(() => this.updateProductOnce(id, dto));
  }

  private async updateProductOnce(id: string, dto: UpdateProductDto): Promise<IProduct> {
    const product = await this.getProductById(id);

    const updates: Partial<IProduct> = {};

    if (dto.categoryId !== undefined) {
      if (dto.categoryId !== null) {
        const category = await this.categoryRepository.findById(dto.categoryId);
        if (!category) {
          throw new NotFoundError('Category');
        }
        updates.categoryId = dto.categoryId;
      } else {
        updates.categoryId = null;
      }
    }

    if (dto.name !== undefined) updates.name = dto.name;
    if (dto.description !== undefined) updates.description = dto.description;
    if (dto.shortDescription !== undefined) updates.shortDescription = dto.shortDescription;
    if (dto.price !== undefined) updates.price = dto.price;
    if (dto.compareAtPrice !== undefined) updates.compareAtPrice = dto.compareAtPrice;
    if (dto.costPrice !== undefined) updates.costPrice = dto.costPrice;
    if (dto.lowStockThreshold !== undefined) updates.lowStockThreshold = dto.lowStockThreshold;
    if (dto.status !== undefined) updates.status = dto.status;
    if (dto.tags !== undefined) updates.tags = dto.tags;
    if (dto.images !== undefined) updates.images = dto.images;
    if (dto.attributes !== undefined) updates.attributes = dto.attributes;
    if (dto.isFeatured !== undefined) updates.isFeatured = dto.isFeatured;
    if (dto.isActive !== undefined) updates.isActive = dto.isActive;

    if (dto.slug !== undefined) {
      const newSlug = toSlug(dto.slug);
      if (newSlug !== product.slug) {
        const exists = await this.productRepository.existsBySlug(newSlug, id);
        if (exists) {
          throw new ConflictError(`Product with slug '${newSlug}' already exists`);
        }
        updates.slug = newSlug;
      }
    }

    if (dto.sku !== undefined) {
      const newSku = dto.sku.trim().toUpperCase();
      if (newSku !== product.sku) {
        const exists = await this.productRepository.existsBySku(newSku, id);
        if (exists) {
          throw new ConflictError(`Product with SKU '${newSku}' already exists`);
        }
        updates.sku = newSku;
      }
    }

    if (dto.variants !== undefined) {
      // Fields left out of an existing variant keep their current value.
      const existing = dto.variants.map((v) =>
        v.id ? product.variants.find(({ id }) => id === v.id) : undefined,
      );
      const skus = assignVariantSkus(
        updates.sku || product.sku,
        dto.variants.map((v, i) => v.sku || existing[i]?.sku),
      );
      updates.variants = dto.variants.map((v, i) => {
        const current = existing[i];
        return {
          id: v.id,
          sku: skus[i],
          name: v.name || current?.name || `Variant ${i + 1}`,
          price: v.price ?? current?.price ?? product.price,
          compareAtPrice:
            v.compareAtPrice === undefined
              ? current?.compareAtPrice
              : (v.compareAtPrice ?? undefined),
          stock: v.stock ?? current?.stock ?? 0,
          attributes: v.attributes ?? current?.attributes ?? {},
          image: v.image ?? current?.image,
        };
      });
    }

    if (dto.stock !== undefined || dto.variants !== undefined) {
      updates.stock = totalStock(updates.variants ?? product.variants, dto.stock ?? product.stock);
    }

    // Keep the sellable status in step with stock, as stock updates do.
    if (
      updates.stock !== undefined &&
      dto.status === undefined &&
      STOREFRONT_PRODUCT_STATUSES.includes(product.status)
    ) {
      updates.status = updates.stock > 0 ? ProductStatus.PUBLISHED : ProductStatus.OUT_OF_STOCK;
    }

    const updated = await this.productRepository.update(id, updates);
    if (!updated) {
      throw new NotFoundError('Product');
    }
    return updated;
  }

  async deleteProduct(id: string): Promise<void> {
    await this.getProductById(id);
    const deleted = await this.productRepository.delete(id);
    if (!deleted) {
      throw new NotFoundError('Product');
    }
  }

  async updateStock(id: string, dto: UpdateStockDto): Promise<IProduct> {
    const product = await this.getProductById(id);
    if (!dto.variantId) assertCanSetTotalStock(product, dto.stock);
    const updated = await this.productRepository.updateStock(id, dto.stock, dto.variantId);
    if (!updated) {
      throw new NotFoundError('Product');
    }
    return updated;
  }
}
