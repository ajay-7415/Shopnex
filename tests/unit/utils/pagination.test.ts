import { parsePagination, buildPaginationMeta } from '../../../src/shared/utils/pagination';

describe('Pagination Utility', () => {
  describe('parsePagination', () => {
    it('should return defaults when no params provided', () => {
      const result = parsePagination({});

      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.skip).toBe(0);
      expect(result.sort).toEqual({ createdAt: -1 });
    });

    it('should parse valid page and limit', () => {
      const result = parsePagination({ page: '3', limit: '10' });

      expect(result.page).toBe(3);
      expect(result.limit).toBe(10);
      expect(result.skip).toBe(20);
    });

    it('should enforce minimum page of 1', () => {
      const result = parsePagination({ page: '-5' });

      expect(result.page).toBe(1);
    });

    it('should enforce minimum limit of 1', () => {
      const result = parsePagination({ limit: '0' });

      expect(result.limit).toBe(1);
    });

    it('should enforce maximum limit of 100', () => {
      const result = parsePagination({ limit: '500' });

      expect(result.limit).toBe(100);
    });

    it('falls back or rounds down when a number is not a whole one', () => {
      expect(parsePagination({ page: 'abc', limit: 'abc' })).toMatchObject({ page: 1, limit: 20 });
      expect(parsePagination({ page: '2.9', limit: '10.5' })).toMatchObject({ page: 2, limit: 10 });
      expect(parsePagination({ page: '9'.repeat(400) }).page).toBe(1);
    });

    it('keeps skip within the range MongoDB accepts', () => {
      expect(Number.isSafeInteger(parsePagination({ page: '9'.repeat(20) }).skip)).toBe(true);
    });

    it('should parse sort parameter ascending', () => {
      const result = parsePagination({ sort: 'price:asc' });

      expect(result.sort).toEqual({ price: 1 });
    });

    it('should parse sort parameter descending', () => {
      const result = parsePagination({ sort: 'name:desc' });

      expect(result.sort).toEqual({ name: -1 });
    });

    it('should default sort to descending when order is missing', () => {
      const result = parsePagination({ sort: 'updatedAt' });

      expect(result.sort).toEqual({ updatedAt: -1 });
    });

    it('should calculate correct skip value', () => {
      const result = parsePagination({ page: '5', limit: '25' });

      expect(result.skip).toBe(100);
    });
  });

  describe('buildPaginationMeta', () => {
    it('should calculate correct totalPages', () => {
      const meta = buildPaginationMeta(1, 20, 100);

      expect(meta).toEqual({
        page: 1,
        limit: 20,
        total: 100,
        totalPages: 5,
      });
    });

    it('should handle zero total', () => {
      const meta = buildPaginationMeta(1, 20, 0);

      expect(meta.totalPages).toBe(0);
    });

    it('should round up totalPages for partial pages', () => {
      const meta = buildPaginationMeta(1, 20, 45);

      expect(meta.totalPages).toBe(3);
    });
  });
});
