import { IReturnRequest, ReturnStatus } from '../../domain/entities/ReturnRequest';

export type CreateReturnData = Omit<IReturnRequest, 'id' | 'createdAt' | 'updatedAt'>;

export interface ReturnQuery {
  status?: ReturnStatus;
  page: number;
  limit: number;
}

export interface IReturnRepository {
  create(data: CreateReturnData): Promise<IReturnRequest>;
  findById(id: string): Promise<IReturnRequest | null>;
  findByOrderId(orderId: string): Promise<IReturnRequest[]>;
  findByUserId(
    userId: string,
    query: ReturnQuery,
  ): Promise<{ returns: IReturnRequest[]; total: number }>;
  findAll(query: ReturnQuery): Promise<{ returns: IReturnRequest[]; total: number }>;
  /**
   * Applies the update only while the return is still in `expectedStatus`,
   * so two admins acting at once cannot both move it. Returns null otherwise.
   */
  updateIfStatus(
    id: string,
    expectedStatus: IReturnRequest['status'],
    data: Partial<IReturnRequest>,
  ): Promise<IReturnRequest | null>;
}
