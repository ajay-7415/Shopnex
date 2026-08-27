import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { CategoryService } from '../../application/services/CategoryService';
import { sendSuccess, sendCreated, sendPaginatedSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class CategoryController {
  constructor(@inject(CategoryService) private readonly categoryService: CategoryService) {}

  createCategory = async (req: Request, res: Response): Promise<void> => {
    const category = await this.categoryService.createCategory(req.body);
    sendCreated(res, category, 'Category created successfully');
  };

  listCategories = async (req: Request, res: Response): Promise<void> => {
    const result = await this.categoryService.listCategories(req.query as any);
    sendPaginatedSuccess(res, result.categories, result.meta, 'Categories retrieved successfully');
  };

  getCategoryTree = async (req: Request, res: Response): Promise<void> => {
    const onlyActive = req.query.includeInactive !== 'true';
    const tree = await this.categoryService.getCategoryTree(onlyActive);
    sendSuccess(res, tree, 'Category tree retrieved successfully');
  };

  getCategoryById = async (req: Request, res: Response): Promise<void> => {
    const category = await this.categoryService.getCategoryById(req.params.id as string);
    sendSuccess(res, category, 'Category retrieved successfully');
  };

  getCategoryBySlug = async (req: Request, res: Response): Promise<void> => {
    const category = await this.categoryService.getCategoryBySlug(req.params.slug as string);
    sendSuccess(res, category, 'Category retrieved successfully');
  };

  updateCategory = async (req: Request, res: Response): Promise<void> => {
    const updated = await this.categoryService.updateCategory(req.params.id as string, req.body);
    sendSuccess(res, updated, 'Category updated successfully');
  };

  deleteCategory = async (req: Request, res: Response): Promise<void> => {
    await this.categoryService.deleteCategory(req.params.id as string);
    sendSuccess(res, null, 'Category deleted successfully');
  };
}
