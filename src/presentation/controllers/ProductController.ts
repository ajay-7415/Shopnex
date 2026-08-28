import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { ProductService } from '../../application/services/ProductService';
import { sendSuccess, sendCreated, sendPaginatedSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class ProductController {
  constructor(@inject(ProductService) private readonly productService: ProductService) {}

  createProduct = async (req: Request, res: Response): Promise<void> => {
    const product = await this.productService.createProduct(req.body);
    sendCreated(res, product, 'Product created successfully');
  };

  listProducts = async (req: Request, res: Response): Promise<void> => {
    // If not admin, restrict to active & published products by default
    const query = { ...req.query };
    if (!req.user || req.user.role !== 'ADMIN') {
      query.isActive = query.isActive !== undefined ? query.isActive : ('true' as any);
    }
    const result = await this.productService.listProducts(query as any);
    sendPaginatedSuccess(res, result.products, result.meta, 'Products retrieved successfully');
  };

  getFeatured = async (req: Request, res: Response): Promise<void> => {
    const limit = req.query.limit ? Number(req.query.limit) : 10;
    const products = await this.productService.getFeaturedProducts(limit);
    sendSuccess(res, products, 'Featured products retrieved successfully');
  };

  getProductById = async (req: Request, res: Response): Promise<void> => {
    const product = await this.productService.getProductById(req.params.id as string);
    sendSuccess(res, product, 'Product retrieved successfully');
  };

  getProductBySlug = async (req: Request, res: Response): Promise<void> => {
    const product = await this.productService.getProductBySlug(req.params.slug as string);
    sendSuccess(res, product, 'Product retrieved successfully');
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
