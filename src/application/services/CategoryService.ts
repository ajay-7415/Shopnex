import { injectable, inject } from 'tsyringe';
import { ICacheService } from '../interfaces/ICacheService';
import { ICategoryRepository } from '../interfaces/ICategoryRepository';
import { ICategory } from '../../domain/entities/Category';
import {
  CreateCategoryDto,
  UpdateCategoryDto,
  CategoryQueryDto,
  CategoryTreeDto,
} from '../dtos/category.dto';
import { NotFoundError, ConflictError, ValidationError } from '../../shared/errors';
import { toSlug } from '../../shared/utils/slugify';
import { parsePagination, buildPaginationMeta } from '../../shared/utils/pagination';

const TREE_TTL_SECONDS = 60;
/** How long product counts may be out of date. Product changes do not clear them. */
const COUNTS_TTL_SECONDS = 60;

@injectable()
export class CategoryService {
  constructor(
    @inject('ICategoryRepository')
    private readonly categoryRepository: ICategoryRepository,
    @inject('ICacheService')
    private readonly cache: Pick<ICacheService, 'get' | 'set' | 'delPattern'>,
  ) {}

  async createCategory(dto: CreateCategoryDto): Promise<ICategory> {
    let slug = dto.slug ? toSlug(dto.slug) : toSlug(dto.name);
    if (!slug) {
      slug = `cat-${Date.now()}`;
    }

    const exists = await this.categoryRepository.existsBySlug(slug);
    if (exists) {
      if (dto.slug) {
        throw new ConflictError(`Category with slug '${slug}' already exists`);
      }
      slug = `${slug}-${Math.random().toString(36).substring(2, 7)}`;
    }

    let level = 0;
    let parentId: string | null = null;

    if (dto.parentId) {
      const parent = await this.categoryRepository.findById(dto.parentId);
      if (!parent) {
        throw new NotFoundError('Parent category');
      }
      level = parent.level + 1;
      parentId = parent.id;
    }

    const created = await this.categoryRepository.create({
      name: dto.name,
      slug,
      description: dto.description,
      image: dto.image,
      parentId,
      level,
      displayOrder: dto.displayOrder ?? 0,
      isActive: dto.isActive ?? true,
    });
    await this.clearTree();
    return created;
  }

  async getCategoryById(id: string): Promise<ICategory> {
    const category = await this.requireCategory(id);
    return (await this.withProductCounts([category]))[0];
  }

  private async requireCategory(id: string): Promise<ICategory> {
    const category = await this.categoryRepository.findById(id);
    if (!category) {
      throw new NotFoundError('Category');
    }
    return category;
  }

  private async withProductCounts(categories: ICategory[]): Promise<ICategory[]> {
    if (categories.length === 0) return categories;
    const counts = await this.productCounts();
    return categories.map((category) => ({
      ...category,
      productCount: counts[category.id] ?? 0,
    }));
  }

  async getCategoryBySlug(slug: string): Promise<ICategory> {
    const category = await this.categoryRepository.findBySlug(slug);
    if (!category) {
      throw new NotFoundError('Category');
    }
    return (await this.withProductCounts([category]))[0];
  }

  async listCategories(query: CategoryQueryDto) {
    const pagination = parsePagination({ page: query.page, limit: query.limit });
    const { categories, total } = await this.categoryRepository.findAll({
      ...query,
      page: pagination.page,
      limit: pagination.limit,
    });

    return {
      categories: await this.withProductCounts(categories),
      meta: buildPaginationMeta(pagination.page, pagination.limit, total),
    };
  }

  async getCategoryTree(onlyActive = true): Promise<CategoryTreeDto[]> {
    const key = `categories:tree:${onlyActive ? 'active' : 'all'}`;
    const cached = await this.cache.get<CategoryTreeDto[]>(key);
    if (cached) return cached;

    const tree = await this.buildCategoryTree(onlyActive);
    await this.cache.set(key, tree, TREE_TTL_SECONDS);
    return tree;
  }

  private async productCounts(): Promise<Record<string, number>> {
    const key = 'categories:product-counts';
    const cached = await this.cache.get<Record<string, number>>(key);
    if (cached) return cached;

    const counts = Object.fromEntries(await this.categoryRepository.countProducts());
    await this.cache.set(key, counts, COUNTS_TTL_SECONDS);
    return counts;
  }

  private async clearTree(): Promise<void> {
    await this.cache.delPattern('categories:tree:*');
  }

  private async buildCategoryTree(onlyActive: boolean): Promise<CategoryTreeDto[]> {
    const filter = onlyActive ? { isActive: true } : {};
    const [allCategories, productCounts] = await Promise.all([
      this.categoryRepository.findAllRaw(filter),
      this.productCounts(),
    ]);

    const categoryMap = new Map<string, CategoryTreeDto>();
    const roots: CategoryTreeDto[] = [];

    // Initialize map
    for (const cat of allCategories) {
      categoryMap.set(cat.id, {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        image: cat.image,
        parentId: cat.parentId,
        level: cat.level,
        isActive: cat.isActive,
        displayOrder: cat.displayOrder,
        productCount: productCounts[cat.id] ?? 0,
        children: [],
        createdAt: cat.createdAt,
        updatedAt: cat.updatedAt,
      });
    }

    // Build hierarchy
    for (const cat of allCategories) {
      const node = categoryMap.get(cat.id)!;
      if (cat.parentId && categoryMap.has(cat.parentId)) {
        categoryMap.get(cat.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    // Sort nodes by displayOrder
    const sortNodes = (nodes: CategoryTreeDto[]) => {
      nodes.sort((a, b) => a.displayOrder - b.displayOrder);
      for (const node of nodes) {
        if (node.children.length > 0) {
          sortNodes(node.children);
        }
      }
    };

    sortNodes(roots);
    return roots;
  }

  async updateCategory(id: string, dto: UpdateCategoryDto): Promise<ICategory> {
    const category = await this.requireCategory(id);

    const updates: Partial<ICategory> = {};

    if (dto.name !== undefined) updates.name = dto.name;
    if (dto.description !== undefined) updates.description = dto.description;
    if (dto.image !== undefined) updates.image = dto.image;
    if (dto.displayOrder !== undefined) updates.displayOrder = dto.displayOrder;
    if (dto.isActive !== undefined) updates.isActive = dto.isActive;

    if (dto.slug !== undefined) {
      const newSlug = toSlug(dto.slug);
      if (newSlug !== category.slug) {
        const exists = await this.categoryRepository.existsBySlug(newSlug, id);
        if (exists) {
          throw new ConflictError(`Category with slug '${newSlug}' already exists`);
        }
        updates.slug = newSlug;
      }
    }

    if (dto.parentId !== undefined) {
      if (dto.parentId === id) {
        throw new ValidationError('A category cannot be its own parent');
      }

      if (dto.parentId === null) {
        updates.parentId = null;
        updates.level = 0;
      } else {
        const parent = await this.categoryRepository.findById(dto.parentId);
        if (!parent) {
          throw new NotFoundError('Parent category');
        }

        // Check cycle: ensure new parent is not a descendant of current category
        const isDescendant = await this.isDescendantOf(dto.parentId, id);
        if (isDescendant) {
          throw new ValidationError('Cannot set parent to a descendant category');
        }

        updates.parentId = parent.id;
        updates.level = parent.level + 1;
      }
    }

    const updated = await this.categoryRepository.update(id, updates);
    if (!updated) {
      throw new NotFoundError('Category');
    }

    if (updates.level !== undefined && updates.level !== category.level) {
      await this.categoryRepository.updateChildrenLevel(id, updates.level);
    }

    await this.clearTree();
    return updated;
  }

  async deleteCategory(id: string): Promise<void> {
    const category = await this.requireCategory(id);

    // Children take the place of the deleted category, one level up with their subtrees.
    await this.categoryRepository.updateChildrenLevel(id, category.level - 1);
    await this.categoryRepository.updateChildrenParent(id, category.parentId || null);

    const deleted = await this.categoryRepository.delete(id);
    if (!deleted) {
      throw new NotFoundError('Category');
    }
    await this.clearTree();
  }

  private async isDescendantOf(targetId: string, ancestorId: string): Promise<boolean> {
    let currentId: string | null = targetId;

    while (currentId) {
      if (currentId === ancestorId) {
        return true;
      }
      const parent: ICategory | null = await this.categoryRepository.findById(currentId);
      currentId = parent?.parentId || null;
    }

    return false;
  }
}
