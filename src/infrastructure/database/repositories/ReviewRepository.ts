import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import { IReviewRepository } from '../../../application/interfaces/IReviewRepository';
import { IReview } from '../../../domain/entities/Review';
import { ReviewStatus } from '../../../domain/enums/ReviewStatus';
import { ReviewModel, IReviewDocument } from '../models/ReviewModel';
import { ReviewQueryDto } from '../../../application/dtos/review.dto';

@injectable()
export class ReviewRepository implements IReviewRepository {
  private toEntity(doc: IReviewDocument): IReview {
    const json = doc.toJSON() as unknown as IReview;
    json.id = doc._id ? doc._id.toString() : '';
    json.productId = doc.productId ? doc.productId.toString() : '';
    json.userId = doc.userId ? doc.userId.toString() : '';
    return json;
  }

  async create(data: Partial<IReview>): Promise<IReview> {
    const doc = await ReviewModel.create({
      ...data,
      productId: new mongoose.Types.ObjectId(data.productId),
      userId: new mongoose.Types.ObjectId(data.userId),
    });
    return this.toEntity(doc);
  }

  async findById(id: string): Promise<IReview | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await ReviewModel.findById(id);
    return doc ? this.toEntity(doc) : null;
  }

  async findByProductAndUser(productId: string, userId: string): Promise<IReview | null> {
    if (!mongoose.Types.ObjectId.isValid(productId) || !mongoose.Types.ObjectId.isValid(userId)) {
      return null;
    }
    const doc = await ReviewModel.findOne({
      productId: new mongoose.Types.ObjectId(productId),
      userId: new mongoose.Types.ObjectId(userId),
    });
    return doc ? this.toEntity(doc) : null;
  }

  async findByProductId(
    productId: string,
    page: number = 1,
    limit: number = 10,
  ): Promise<{ reviews: IReview[]; total: number }> {
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return { reviews: [], total: 0 };
    }

    const filter = {
      productId: new mongoose.Types.ObjectId(productId),
      status: ReviewStatus.APPROVED,
    };

    const skip = (Math.max(1, page) - 1) * Math.max(1, limit);
    const [total, docs] = await Promise.all([
      ReviewModel.countDocuments(filter),
      ReviewModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return {
      reviews: docs.map((doc) => this.toEntity(doc)),
      total,
    };
  }

  async findAll(query: ReviewQueryDto): Promise<{ reviews: IReview[]; total: number }> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, Math.min(100, query.limit || 20));
    const skip = (page - 1) * limit;

    const filter: any = {};
    if (query.status) {
      filter.status = query.status;
    }
    if (query.productId && mongoose.Types.ObjectId.isValid(query.productId)) {
      filter.productId = new mongoose.Types.ObjectId(query.productId);
    }
    if (query.userId && mongoose.Types.ObjectId.isValid(query.userId)) {
      filter.userId = new mongoose.Types.ObjectId(query.userId);
    }

    const [total, docs] = await Promise.all([
      ReviewModel.countDocuments(filter),
      ReviewModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return {
      reviews: docs.map((doc) => this.toEntity(doc)),
      total,
    };
  }

  async update(id: string, data: Partial<IReview>): Promise<IReview | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await ReviewModel.findByIdAndUpdate(id, { $set: data }, { new: true });
    return doc ? this.toEntity(doc) : null;
  }

  async delete(id: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return false;
    }
    const result = await ReviewModel.findByIdAndDelete(id);
    return !!result;
  }

  async calculateProductRatingStats(
    productId: string,
  ): Promise<{ averageRating: number; reviewCount: number }> {
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return { averageRating: 0, reviewCount: 0 };
    }

    const stats = await ReviewModel.aggregate([
      {
        $match: {
          productId: new mongoose.Types.ObjectId(productId),
          status: ReviewStatus.APPROVED,
        },
      },
      {
        $group: {
          _id: null,
          averageRating: { $avg: '$rating' },
          reviewCount: { $sum: 1 },
        },
      },
    ]);

    if (!stats || stats.length === 0) {
      return { averageRating: 0, reviewCount: 0 };
    }

    return {
      averageRating: Math.round(stats[0].averageRating * 10) / 10,
      reviewCount: stats[0].reviewCount,
    };
  }
}
