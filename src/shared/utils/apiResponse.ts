import { Response } from 'express';

/**
 * Standardized API response format.
 * All API responses MUST use these helpers for consistency.
 */

interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  message: string;
  meta?: PaginationMeta;
  errors: Array<{ field: string | null; message: string; code: string }>;
}

/**
 * Send a success response (200).
 */
export function sendSuccess<T>(res: Response, data: T, message = 'Success', statusCode = 200) {
  const response: ApiResponse<T> = {
    success: true,
    data,
    message,
    errors: [],
  };
  res.status(statusCode).json(response);
}

/**
 * Send a success response with pagination metadata.
 */
export function sendPaginatedSuccess<T>(
  res: Response,
  data: T,
  meta: PaginationMeta,
  message = 'Success',
) {
  const response: ApiResponse<T> = {
    success: true,
    data,
    message,
    meta,
    errors: [],
  };
  res.status(200).json(response);
}

/**
 * Send a created response (201).
 */
export function sendCreated<T>(res: Response, data: T, message = 'Created successfully') {
  sendSuccess(res, data, message, 201);
}

/**
 * Send a no-content response (204).
 */
export function sendNoContent(res: Response) {
  res.status(204).send();
}
