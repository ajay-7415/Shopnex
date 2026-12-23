import { ICategory } from '../../domain/entities/Category';
import { CategoryQueryDto } from '../dtos/category.dto';

export interface ICategoryRepository {
  create(data: Partial<ICategory>): Promise<ICategory>;
  findById(id: string): Promise<ICategory | null>;
  findBySlug(slug: string): Promise<ICategory | null>;
  findAll(query: CategoryQueryDto): Promise<{ categories: ICategory[]; total: number }>;
  findAllRaw(filter?: Record<string, unknown>): Promise<ICategory[]>;
  findChildren(parentId: string): Promise<ICategory[]>;
  update(id: string, data: Partial<ICategory>): Promise<ICategory | null>;
  delete(id: string): Promise<boolean>;
  existsBySlug(slug: string, excludeId?: string): Promise<boolean>;
  /** Counts the products shoppers can see directly in each category, by category id. */
  countProducts(categoryIds?: string[]): Promise<Map<string, number>>;
  updateChildrenParent(oldParentId: string, newParentId: string | null): Promise<void>;
  updateChildrenLevel(parentId: string, parentLevel: number): Promise<void>;
}
