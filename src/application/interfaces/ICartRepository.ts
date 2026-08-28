import { ICart } from '../../domain/entities/Cart';

export interface ICartRepository {
  findByUserId(userId: string): Promise<ICart | null>;
  save(cart: Partial<ICart> & { userId: string }): Promise<ICart>;
  clear(userId: string): Promise<boolean>;
  delete(userId: string): Promise<boolean>;
}
