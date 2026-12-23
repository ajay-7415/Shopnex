import { Router } from 'express';
import { container } from 'tsyringe';
import { ProductController } from '../../controllers/ProductController';
import { validate } from '../../middleware/validate.middleware';
import { publicCache } from '../../middleware/cacheControl.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import {
  createProductSchema,
  updateProductSchema,
  productIdParamSchema,
  productSlugParamSchema,
  productQuerySchema,
  updateStockSchema,
} from '../../validators/product.validator';
import { asyncHandler } from '../../../shared/utils';

const productRouter = Router();
const getController = () => container.resolve(ProductController);

// ─── Public Endpoints ────────────────────────────────────────────────────────
productRouter.get(
  '/featured',
  publicCache,
  asyncHandler((req, res) => getController().getFeatured(req, res)),
);

productRouter.get(
  '/slug/:slug',
  publicCache,
  validate(productSlugParamSchema),
  asyncHandler((req, res) => getController().getProductBySlug(req, res)),
);

productRouter.get(
  '/export.csv',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(productQuerySchema),
  asyncHandler((req, res) => getController().exportProducts(req, res)),
);

productRouter.get(
  '/admin/all',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(productQuerySchema),
  asyncHandler((req, res) => getController().listProductsAdmin(req, res)),
);

productRouter.get(
  '/admin/:id',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(productIdParamSchema),
  asyncHandler((req, res) => getController().getProductAdmin(req, res)),
);

productRouter.get(
  '/:id',
  publicCache,
  validate(productIdParamSchema),
  asyncHandler((req, res) => getController().getProductById(req, res)),
);

productRouter.get(
  '/',
  publicCache,
  validate(productQuerySchema),
  asyncHandler((req, res) => getController().listProducts(req, res)),
);

// ─── Admin Endpoints ─────────────────────────────────────────────────────────
productRouter.post(
  '/',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(createProductSchema),
  asyncHandler((req, res) => getController().createProduct(req, res)),
);

productRouter.patch(
  '/:id/stock',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(updateStockSchema),
  asyncHandler((req, res) => getController().updateStock(req, res)),
);

productRouter.patch(
  '/:id',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(updateProductSchema),
  asyncHandler((req, res) => getController().updateProduct(req, res)),
);

productRouter.delete(
  '/:id',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(productIdParamSchema),
  asyncHandler((req, res) => getController().deleteProduct(req, res)),
);

export { productRouter };
