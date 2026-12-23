import 'reflect-metadata';
import { CategoryService } from '../../../src/application/services/CategoryService';
import { ICategoryRepository } from '../../../src/application/interfaces/ICategoryRepository';
import { RedisCacheService } from '../../../src/infrastructure/cache/RedisCacheService';
import { NotFoundError, ConflictError, ValidationError } from '../../../src/shared/errors';
import { ICategory } from '../../../src/domain/entities/Category';

describe('CategoryService (Unit Tests)', () => {
  let categoryService: CategoryService;
  let mockCategoryRepo: jest.Mocked<ICategoryRepository>;

  const mockRootCategory: ICategory = {
    id: 'cat-root-1',
    name: 'Electronics',
    slug: 'electronics',
    description: 'Electronic items',
    parentId: null,
    level: 0,
    isActive: true,
    displayOrder: 1,
    productCount: 5,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockChildCategory: ICategory = {
    id: 'cat-child-1',
    name: 'Smartphones',
    slug: 'smartphones',
    description: 'Mobile smartphones',
    parentId: 'cat-root-1',
    level: 1,
    isActive: true,
    displayOrder: 1,
    productCount: 3,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockCategoryRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findBySlug: jest.fn(),
      findAll: jest.fn(),
      findAllRaw: jest.fn(),
      findChildren: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      existsBySlug: jest.fn(),
      countProducts: jest.fn().mockResolvedValue(
        new Map([
          ['cat-root-1', 5],
          ['cat-child-1', 3],
        ]),
      ),
      updateChildrenParent: jest.fn(),
      updateChildrenLevel: jest.fn(),
    };

    categoryService = new CategoryService(mockCategoryRepo, new RedisCacheService());
  });

  describe('createCategory', () => {
    it('should create root category with level 0 and auto-generated slug', async () => {
      mockCategoryRepo.existsBySlug.mockResolvedValue(false);
      mockCategoryRepo.create.mockResolvedValue(mockRootCategory);

      const result = await categoryService.createCategory({
        name: 'Electronics',
        description: 'Electronic items',
      });

      expect(result).toEqual(mockRootCategory);
      expect(mockCategoryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Electronics',
          slug: 'electronics',
          level: 0,
          parentId: null,
        }),
      );
    });

    it('should create child category with level = parent.level + 1', async () => {
      mockCategoryRepo.existsBySlug.mockResolvedValue(false);
      mockCategoryRepo.findById.mockResolvedValue(mockRootCategory);
      mockCategoryRepo.create.mockResolvedValue(mockChildCategory);

      const result = await categoryService.createCategory({
        name: 'Smartphones',
        parentId: 'cat-root-1',
      });

      expect(result).toEqual(mockChildCategory);
      expect(mockCategoryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          level: 1,
          parentId: 'cat-root-1',
        }),
      );
    });

    it('should throw NotFoundError if parent category does not exist', async () => {
      mockCategoryRepo.existsBySlug.mockResolvedValue(false);
      mockCategoryRepo.findById.mockResolvedValue(null);

      await expect(
        categoryService.createCategory({
          name: 'Smartphones',
          parentId: 'non-existent-parent',
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it('should throw ConflictError if custom slug already exists', async () => {
      mockCategoryRepo.existsBySlug.mockResolvedValue(true);

      await expect(
        categoryService.createCategory({
          name: 'Electronics',
          slug: 'electronics',
        }),
      ).rejects.toThrow(ConflictError);
    });

    it('should append random suffix if auto slug collides', async () => {
      mockCategoryRepo.existsBySlug.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      mockCategoryRepo.create.mockResolvedValue(mockRootCategory);

      await categoryService.createCategory({
        name: 'Electronics',
      });

      expect(mockCategoryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          slug: expect.stringMatching(/^electronics-[a-z0-9]+$/),
        }),
      );
    });
  });

  describe('getCategoryById', () => {
    it('should return category when found', async () => {
      mockCategoryRepo.findById.mockResolvedValue(mockRootCategory);

      const result = await categoryService.getCategoryById('cat-root-1');
      expect(result).toEqual(mockRootCategory);
    });

    it('should throw NotFoundError when category not found', async () => {
      mockCategoryRepo.findById.mockResolvedValue(null);

      await expect(categoryService.getCategoryById('invalid-id')).rejects.toThrow(NotFoundError);
    });
  });

  describe('getCategoryBySlug', () => {
    it('should return category when slug matches', async () => {
      mockCategoryRepo.findBySlug.mockResolvedValue(mockRootCategory);

      const result = await categoryService.getCategoryBySlug('electronics');
      expect(result).toEqual(mockRootCategory);
    });

    it('should throw NotFoundError when slug not found', async () => {
      mockCategoryRepo.findBySlug.mockResolvedValue(null);

      await expect(categoryService.getCategoryBySlug('unknown-slug')).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('listCategories', () => {
    it('should return paginated categories', async () => {
      mockCategoryRepo.findAll.mockResolvedValue({
        categories: [mockRootCategory, mockChildCategory],
        total: 2,
      });

      const result = await categoryService.listCategories({ page: 1, limit: 10 });
      expect(result.categories).toHaveLength(2);
      expect(result.meta.total).toBe(2);
      expect(result.meta.page).toBe(1);
    });
  });

  describe('getCategoryTree', () => {
    it('should build hierarchical tree of categories', async () => {
      mockCategoryRepo.findAllRaw.mockResolvedValue([mockRootCategory, mockChildCategory]);

      const tree = await categoryService.getCategoryTree(true);

      expect(tree).toHaveLength(1);
      expect(tree[0].id).toBe('cat-root-1');
      expect(tree[0].children).toHaveLength(1);
      expect(tree[0].children[0].id).toBe('cat-child-1');
    });

    it('reuses the tree until a category is created, updated or deleted', async () => {
      mockCategoryRepo.findAllRaw.mockResolvedValue([mockRootCategory, mockChildCategory]);
      mockCategoryRepo.findById.mockResolvedValue(mockChildCategory);
      mockCategoryRepo.create.mockResolvedValue(mockRootCategory);
      mockCategoryRepo.update.mockResolvedValue(mockChildCategory);
      mockCategoryRepo.delete.mockResolvedValue(true);
      const loads = () => mockCategoryRepo.findAllRaw.mock.calls.length;

      const first = await categoryService.getCategoryTree();
      const second = await categoryService.getCategoryTree();
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      expect(loads()).toBe(1);

      // The admin view, with inactive categories, is kept apart.
      await categoryService.getCategoryTree(false);
      expect(loads()).toBe(2);

      const changes = [
        () => categoryService.createCategory({ name: 'New' }),
        () => categoryService.updateCategory('cat-child-1', { description: 'Changed' }),
        () => categoryService.deleteCategory('cat-child-1'),
      ];
      for (const change of changes) {
        const before = loads();
        await change();
        await categoryService.getCategoryTree();
        expect(loads()).toBe(before + 1);
      }
    });

    it('reports live product counts instead of the stored ones', async () => {
      const stored = { ...mockRootCategory, productCount: 0 };
      mockCategoryRepo.findAllRaw.mockResolvedValue([stored]);
      mockCategoryRepo.findAll.mockResolvedValue({ categories: [stored], total: 1 });
      mockCategoryRepo.findById.mockResolvedValue(stored);

      const [root] = await categoryService.getCategoryTree();
      const { categories } = await categoryService.listCategories({});

      expect(root.productCount).toBe(5);
      expect(categories[0].productCount).toBe(5);
      expect((await categoryService.getCategoryById('cat-root-1')).productCount).toBe(5);
      // Counting reads every product, so the result is shared for a while.
      expect(mockCategoryRepo.countProducts).toHaveBeenCalledTimes(1);
    });
  });

  describe('updateCategory', () => {
    it('should successfully update category fields', async () => {
      mockCategoryRepo.findById.mockResolvedValue(mockRootCategory);
      mockCategoryRepo.update.mockResolvedValue({
        ...mockRootCategory,
        name: 'Electronics & Gadgets',
      });

      const result = await categoryService.updateCategory('cat-root-1', {
        name: 'Electronics & Gadgets',
      });

      expect(result.name).toBe('Electronics & Gadgets');
    });

    it('should throw ValidationError if category is set as its own parent', async () => {
      mockCategoryRepo.findById.mockResolvedValue(mockRootCategory);

      await expect(
        categoryService.updateCategory('cat-root-1', {
          parentId: 'cat-root-1',
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError if category parent is set to its descendant', async () => {
      mockCategoryRepo.findById.mockImplementation(async (id: string) => {
        if (id === 'cat-root-1') return mockRootCategory;
        if (id === 'cat-child-1') return mockChildCategory;
        return null;
      });

      await expect(
        categoryService.updateCategory('cat-root-1', {
          parentId: 'cat-child-1',
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ConflictError if new slug belongs to another category', async () => {
      mockCategoryRepo.findById.mockResolvedValue(mockRootCategory);
      mockCategoryRepo.existsBySlug.mockResolvedValue(true);

      await expect(
        categoryService.updateCategory('cat-root-1', {
          slug: 'smartphones',
        }),
      ).rejects.toThrow(ConflictError);
    });

    it('should reset level to 0 when parentId is set to null', async () => {
      mockCategoryRepo.findById.mockResolvedValue(mockChildCategory);
      mockCategoryRepo.update.mockResolvedValue({
        ...mockChildCategory,
        parentId: null,
        level: 0,
      });

      const updated = await categoryService.updateCategory('cat-child-1', {
        parentId: null,
      });

      expect(updated.level).toBe(0);
      expect(mockCategoryRepo.updateChildrenLevel).toHaveBeenCalledWith('cat-child-1', 0);
    });
  });

  describe('deleteCategory', () => {
    it('should reassign children and delete category', async () => {
      mockCategoryRepo.findById.mockResolvedValue(mockRootCategory);
      mockCategoryRepo.delete.mockResolvedValue(true);

      await categoryService.deleteCategory('cat-root-1');

      expect(mockCategoryRepo.updateChildrenLevel).toHaveBeenCalledWith('cat-root-1', -1);
      expect(mockCategoryRepo.updateChildrenParent).toHaveBeenCalledWith('cat-root-1', null);
      expect(mockCategoryRepo.delete).toHaveBeenCalledWith('cat-root-1');
    });

    it('should throw NotFoundError if category to delete does not exist', async () => {
      mockCategoryRepo.findById.mockResolvedValue(null);

      await expect(categoryService.deleteCategory('unknown-id')).rejects.toThrow(NotFoundError);
    });
  });
});
