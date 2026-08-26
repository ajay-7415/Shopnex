import { CONSTANTS } from '../../config/constants';

/**
 * Pagination query parameters interface.
 */
export interface PaginationQuery {
  page: number;
  limit: number;
  skip: number;
  sort: Record<string, 1 | -1>;
}

/**
 * Parse pagination parameters from request query.
 * Enforces defaults and maximum limits.
 */
export function parsePagination(query: Record<string, unknown>): PaginationQuery {
  const rawPage = query.page !== undefined ? Number(query.page) : CONSTANTS.PAGINATION.DEFAULT_PAGE;
  const page = Math.max(1, isNaN(rawPage) ? CONSTANTS.PAGINATION.DEFAULT_PAGE : rawPage);

  const rawLimit =
    query.limit !== undefined ? Number(query.limit) : CONSTANTS.PAGINATION.DEFAULT_LIMIT;
  const parsedLimit = isNaN(rawLimit) ? CONSTANTS.PAGINATION.DEFAULT_LIMIT : rawLimit;
  const limit = Math.min(Math.max(1, parsedLimit), CONSTANTS.PAGINATION.MAX_LIMIT);

  const skip = (page - 1) * limit;

  // Parse sort parameter: "field:order" e.g., "createdAt:desc"
  const sortParam = (query.sort as string) || 'createdAt:desc';
  const [sortField, sortOrder] = sortParam.split(':');
  const sort: Record<string, 1 | -1> = {
    [sortField || 'createdAt']: sortOrder === 'asc' ? 1 : -1,
  };

  return { page, limit, skip, sort };
}

/**
 * Calculate pagination metadata for response.
 */
export function buildPaginationMeta(page: number, limit: number, total: number) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}
