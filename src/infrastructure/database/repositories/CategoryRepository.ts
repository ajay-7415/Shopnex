import { literalSearch } from '../../../shared/utils/literalSearch';
import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import { ICategoryRepository } from '../../../application/interfaces/ICategoryRepository';
import { ICategory } from '../../../domain/entities/Category';
import { CategoryQueryDto } from '../../../application/dtos/category.dto';
import { STOREFRONT_PRODUCT_STATUSES } from '../../../domain/enums/ProductStatus';
import { ProductModel } from '../models/ProductModel';
import { CategoryModel, ICategoryDocument } from '../models/CategoryModel';

@injectable()
export class CategoryRepository implements ICategoryRepository {
  private toEntity(doc: ICategoryDocument): ICategory {
    const json = doc.toJSON() as unknown as ICategory;
    json.id = doc._id.toString();
    json.parentId = doc.parentId ? doc.parentId.toString() : null;
    return json;
  }

  async create(data: Partial<ICategory>): Promise<ICategory> {
    const category = new CategoryModel({
      name: data.name,
      slug: data.slug,
      description: data.description,
      image: data.image,
      parentId: data.parentId ? new mongoose.Types.ObjectId(data.parentId) : null,
      level: data.level ?? 0,
      isActive: data.isActive ?? true,
      displayOrder: data.displayOrder ?? 0,
    });

    const saved = await category.save();
    return this.toEntity(saved);
  }

  async findById(id: string): Promise<ICategory | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const category = await CategoryModel.findById(id);
    return category ? this.toEntity(category) : null;
  }

  async findBySlug(slug: string): Promise<ICategory | null> {
    const category = await CategoryModel.findOne({ slug: slug.toLowerCase() });
    return category ? this.toEntity(category) : null;
  }

  async findAll(query: CategoryQueryDto): Promise<{ categories: ICategory[]; total: number }> {
    const filter: Record<string, any> = {};

    if (query.isActive !== undefined) {
      filter.isActive = query.isActive;
    }

    if (query.parentId !== undefined) {
      if (query.parentId === null || query.parentId === 'null' || query.parentId === '') {
        filter.parentId = null;
      } else if (mongoose.Types.ObjectId.isValid(query.parentId)) {
        filter.parentId = new mongoose.Types.ObjectId(query.parentId);
      }
    }

    if (query.level !== undefined) {
      filter.level = query.level;
    }

    if (query.search) {
      const searchRegex = literalSearch(query.search);
      filter.$or = [{ name: searchRegex }, { description: searchRegex }];
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, Math.min(100, query.limit || 20));
    const skip = (page - 1) * limit;

    const sortField = query.sortBy || 'displayOrder';
    const sortOrder = query.sortOrder === 'desc' ? -1 : 1;
    const sort: Record<string, any> = { [sortField]: sortOrder };

    const [total, docs] = await Promise.all([
      CategoryModel.countDocuments(filter),
      CategoryModel.find(filter).sort(sort).skip(skip).limit(limit),
    ]);

    return {
      categories: docs.map((d) => this.toEntity(d)),
      total,
    };
  }

  async findAllRaw(filter: Record<string, unknown> = {}): Promise<ICategory[]> {
    const docs = await CategoryModel.find(filter).sort({ displayOrder: 1, name: 1 });
    return docs.map((d) => this.toEntity(d));
  }

  async findChildren(parentId: string): Promise<ICategory[]> {
    if (!mongoose.Types.ObjectId.isValid(parentId)) {
      return [];
    }
    const docs = await CategoryModel.find({ parentId: new mongoose.Types.ObjectId(parentId) }).sort(
      {
        displayOrder: 1,
      },
    );
    return docs.map((d) => this.toEntity(d));
  }

  async update(id: string, data: Partial<ICategory>): Promise<ICategory | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }

    const updateDoc: Record<string, any> = {};
    if (data.name !== undefined) updateDoc.name = data.name;
    if (data.slug !== undefined) updateDoc.slug = data.slug;
    if (data.description !== undefined) updateDoc.description = data.description;
    if (data.image !== undefined) updateDoc.image = data.image;
    if (data.displayOrder !== undefined) updateDoc.displayOrder = data.displayOrder;
    if (data.isActive !== undefined) updateDoc.isActive = data.isActive;
    if (data.level !== undefined) updateDoc.level = data.level;

    if (data.parentId !== undefined) {
      updateDoc.parentId =
        data.parentId && mongoose.Types.ObjectId.isValid(data.parentId)
          ? new mongoose.Types.ObjectId(data.parentId)
          : null;
    }

    const updated = await CategoryModel.findByIdAndUpdate(id, { $set: updateDoc }, { new: true });
    return updated ? this.toEntity(updated) : null;
  }

  async delete(id: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return false;
    }
    const res = await CategoryModel.findByIdAndDelete(id);
    return !!res;
  }

  async existsBySlug(slug: string, excludeId?: string): Promise<boolean> {
    const filter: Record<string, any> = { slug: slug.toLowerCase() };
    if (excludeId && mongoose.Types.ObjectId.isValid(excludeId)) {
      filter._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
    }
    const count = await CategoryModel.countDocuments(filter);
    return count > 0;
  }

  async countProducts(categoryIds?: string[]): Promise<Map<string, number>> {
    const counts = await ProductModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      {
        $match: {
          categoryId: categoryIds
            ? { $in: categoryIds.map((id) => new mongoose.Types.ObjectId(id)) }
            : { $ne: null },
          isActive: true,
          status: { $in: STOREFRONT_PRODUCT_STATUSES },
        },
      },
      { $group: { _id: '$categoryId', count: { $sum: 1 } } },
    ]);
    return new Map(counts.map(({ _id, count }) => [_id.toString(), count]));
  }

  async updateChildrenParent(oldParentId: string, newParentId: string | null): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(oldParentId)) {
      return;
    }
    const targetParent =
      newParentId && mongoose.Types.ObjectId.isValid(newParentId)
        ? new mongoose.Types.ObjectId(newParentId)
        : null;

    await CategoryModel.updateMany(
      { parentId: new mongoose.Types.ObjectId(oldParentId) },
      { $set: { parentId: targetParent } },
    );
  }

  async updateChildrenLevel(parentId: string, parentLevel: number): Promise<void> {
    const children = await this.findChildren(parentId);
    for (const child of children) {
      const childLevel = parentLevel + 1;
      await this.update(child.id, { level: childLevel });
      await this.updateChildrenLevel(child.id, childLevel);
    }
  }
}
