export interface CreateCategoryDto {
  name: string;
  slug?: string;
  description?: string;
  image?: string;
  parentId?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface UpdateCategoryDto {
  name?: string;
  slug?: string;
  description?: string;
  image?: string;
  parentId?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface CategoryQueryDto {
  page?: number;
  limit?: number;
  parentId?: string | null;
  isActive?: boolean;
  search?: string;
  level?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface CategoryTreeDto {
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
  children: CategoryTreeDto[];
  createdAt: Date;
  updatedAt: Date;
}
