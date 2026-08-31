import { Router } from 'express';
import { container } from 'tsyringe';
import { CategoryController } from '../../controllers/CategoryController';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import {
  createCategorySchema,
  updateCategorySchema,
  categoryIdParamSchema,
  categorySlugParamSchema,
  categoryQuerySchema,
} from '../../validators/category.validator';
import { asyncHandler } from '../../../shared/utils';

const categoryRouter = Router();
const getController = () => container.resolve(CategoryController);

// ─── Public Endpoints ────────────────────────────────────────────────────────
categoryRouter.get(
  '/tree',
  asyncHandler((req, res) => getController().getCategoryTree(req, res)),
);

categoryRouter.get(
  '/slug/:slug',
  validate(categorySlugParamSchema),
  asyncHandler((req, res) => getController().getCategoryBySlug(req, res)),
);

categoryRouter.get(
  '/:id',
  validate(categoryIdParamSchema),
  asyncHandler((req, res) => getController().getCategoryById(req, res)),
);

categoryRouter.get(
  '/',
  validate(categoryQuerySchema),
  asyncHandler((req, res) => getController().listCategories(req, res)),
);

// ─── Admin Endpoints ─────────────────────────────────────────────────────────
categoryRouter.post(
  '/',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(createCategorySchema),
  asyncHandler((req, res) => getController().createCategory(req, res)),
);

categoryRouter.patch(
  '/:id',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(updateCategorySchema),
  asyncHandler((req, res) => getController().updateCategory(req, res)),
);

categoryRouter.delete(
  '/:id',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(categoryIdParamSchema),
  asyncHandler((req, res) => getController().deleteCategory(req, res)),
);

export { categoryRouter };
