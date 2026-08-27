export interface ICategory {
  id: string;
  name: string;
  slug: string;
  description?: string;
  image?: string;
  parentId?: string | null;
  level: number;
  isActive: boolean;
  displayOrder: number;
  productCount?: number;
  createdAt: Date;
  updatedAt: Date;
}
