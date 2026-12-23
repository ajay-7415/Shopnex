import { ReturnReason, ReturnStatus } from '../../domain/entities/ReturnRequest';

export interface CreateReturnDto {
  items: Array<{ productId: string; variantId?: string | null; quantity: number }>;
  reason: ReturnReason;
  note?: string;
}

export interface ReturnListQueryDto {
  status?: ReturnStatus;
  page?: number;
  limit?: number;
}
