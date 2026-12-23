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

function toWholeNumber(value: unknown, fallback: number): number {
  const parsed = value === undefined ? fallback : Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

/**
 * Parse pagination parameters from request query.
 * Enforces defaults and maximum limits.
 */
export function parsePagination(query: Record<string, unknown>): PaginationQuery {
  const { DEFAULT_PAGE, DEFAULT_LIMIT, MAX_LIMIT } = CONSTANTS.PAGINATION;
  const limit = Math.min(Math.max(1, toWholeNumber(query.limit, DEFAULT_LIMIT)), MAX_LIMIT);
  // MongoDB rejects a skip beyond the safe integer range.
  const maxPage = Math.floor(Number.MAX_SAFE_INTEGER / limit);
  const page = Math.min(Math.max(1, toWholeNumber(query.page, DEFAULT_PAGE)), maxPage);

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
