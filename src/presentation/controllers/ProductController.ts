import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { ProductService } from '../../application/services/ProductService';
import { IProduct } from '../../domain/entities/Product';
import { STOREFRONT_PRODUCT_STATUSES } from '../../domain/enums/ProductStatus';
import { NotFoundError } from '../../shared/errors';
import { productQuerySchema } from '../validators/product.validator';
import { renderProductCsv } from './productCsv';
import { sendSuccess, sendCreated, sendPaginatedSuccess } from '../../shared/utils/apiResponse';

function toStorefrontProduct(product: IProduct): Omit<IProduct, 'costPrice'> {
  const response = { ...product };
  delete response.costPrice;
  return response;
}

function requireStorefrontProduct(product: IProduct): Omit<IProduct, 'costPrice'> {
  if (!product.isActive || !STOREFRONT_PRODUCT_STATUSES.includes(product.status)) {
    throw new NotFoundError('Product');
  }
  return toStorefrontProduct(product);
}

@injectable()
export class ProductController {
  constructor(@inject(ProductService) private readonly productService: ProductService) {}

  createProduct = async (req: Request, res: Response): Promise<void> => {
    const product = await this.productService.createProduct(req.body);
    sendCreated(res, product, 'Product created successfully');
  };

  listProducts = async (req: Request, res: Response): Promise<void> => {
    const { query } = productQuerySchema.parse({ query: req.query });
    const { products, meta } = await this.productService.listProducts({
      ...query,
      storefrontOnly: true,
    });
    sendPaginatedSuccess(
      res,
      products.map(toStorefrontProduct),
      meta,
      'Products retrieved successfully',
    );
  };

  /** Lists every product, drafts and archived ones included. */
  listProductsAdmin = async (req: Request, res: Response): Promise<void> => {
    const { query } = productQuerySchema.parse({ query: req.query });
    const { products, meta } = await this.productService.listProducts(query);
    sendPaginatedSuccess(res, products, meta, 'All products retrieved successfully');
  };

  getProductAdmin = async (req: Request, res: Response): Promise<void> => {
    const product = await this.productService.getProductById(req.params.id as string);
    sendSuccess(res, product, 'Product retrieved successfully');
  };

  exportProducts = async (req: Request, res: Response): Promise<void> => {
    const { query } = productQuerySchema.parse({ query: req.query });
    const { products, meta } = await this.productService.listProducts({
      ...query,
      limit: query.limit ?? 100,
    });
    res
      .set('Cache-Control', 'private, no-store')
      .set('X-Total-Pages', String(meta.totalPages))
      .attachment('shopnex-products.csv')
      .type('text/csv')
      .send(renderProductCsv(products));
  };

  getFeatured = async (req: Request, res: Response): Promise<void> => {
    const limit = req.query.limit ? Number(req.query.limit) : 10;
    const products = await this.productService.getFeaturedProducts(limit);
    sendSuccess(res, products.map(toStorefrontProduct), 'Featured products retrieved successfully');
  };

  getProductById = async (req: Request, res: Response): Promise<void> => {
    const product = await this.productService.getProductById(req.params.id as string);
    sendSuccess(res, requireStorefrontProduct(product), 'Product retrieved successfully');
  };

  getProductBySlug = async (req: Request, res: Response): Promise<void> => {
    const product = await this.productService.getProductBySlug(req.params.slug as string);
    sendSuccess(res, requireStorefrontProduct(product), 'Product retrieved successfully');
  };

  updateProduct = async (req: Request, res: Response): Promise<void> => {
    const updated = await this.productService.updateProduct(req.params.id as string, req.body);
    sendSuccess(res, updated, 'Product updated successfully');
  };

  deleteProduct = async (req: Request, res: Response): Promise<void> => {
    await this.productService.deleteProduct(req.params.id as string);
    sendSuccess(res, null, 'Product deleted successfully');
  };

  updateStock = async (req: Request, res: Response): Promise<void> => {
    const updated = await this.productService.updateStock(req.params.id as string, req.body);
    sendSuccess(res, updated, 'Product stock updated successfully');
  };
}
