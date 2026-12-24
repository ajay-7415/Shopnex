import { UserRole } from '../domain/enums/UserRole';

/**
 * Application-wide constants.
 * Centralized configuration values that don't change per environment.
 */
export const CONSTANTS = {
  /** API version prefix */
  API_PREFIX: '/api/v1',

  /** Pagination defaults */
  PAGINATION: {
    DEFAULT_PAGE: 1,
    DEFAULT_LIMIT: 20,
    MAX_LIMIT: 100,
  },

  /** Password requirements */
  PASSWORD: {
    MIN_LENGTH: 8,
    /** bcrypt ignores everything after this many bytes. */
    MAX_BYTES: 72,
    SALT_ROUNDS: 12,
  },

  /** Most lines in one cart or order; each one is a write in the checkout transaction */
  MAX_ORDER_ITEMS: 100,

  /** Most saved addresses per customer */
  MAX_ADDRESSES: 20,

  /**
   * Failed logins allowed for one account before signing in pauses, and for how long: from one
   * network, and from all networks together. The second is high enough that keeping a customer
   * out takes at least ten networks.
   */
  LOGIN_LOCKOUT: {
    MAX_ATTEMPTS: 5,
    MAX_ATTEMPTS_ALL_NETWORKS: 50,
    LOCK_MS: 15 * 60 * 1000,
  },

  /** Token types */
  TOKEN_TYPES: {
    ACCESS: 'access',
    REFRESH: 'refresh',
    RESET_PASSWORD: 'reset_password',
    EMAIL_VERIFICATION: 'email_verification',
  } as const,

  /** User roles */
  ROLES: UserRole,

  /** Order statuses */
  ORDER_STATUS: {
    PENDING: 'pending',
    CONFIRMED: 'confirmed',
    PROCESSING: 'processing',
    SHIPPED: 'shipped',
    DELIVERED: 'delivered',
    CANCELLED: 'cancelled',
    REFUNDED: 'refunded',
  } as const,

  /** Payment statuses */
  PAYMENT_STATUS: {
    PENDING: 'pending',
    COMPLETED: 'completed',
    FAILED: 'failed',
    REFUNDED: 'refunded',
  } as const,

  /** Product statuses */
  PRODUCT_STATUS: {
    DRAFT: 'draft',
    ACTIVE: 'active',
    ARCHIVED: 'archived',
    OUT_OF_STOCK: 'out_of_stock',
  } as const,

  /** Cache TTL in seconds */
  CACHE_TTL: {
    SHORT: 60, // 1 minute
    MEDIUM: 300, // 5 minutes
    LONG: 3600, // 1 hour
    VERY_LONG: 86400, // 24 hours
  },

  /** Rate limit presets */
  RATE_LIMITS: {
    AUTH: { windowMs: 15 * 60 * 1000, max: 10 }, // 10 requests per 15 min
    API: { windowMs: 15 * 60 * 1000, max: 100 }, // 100 requests per 15 min
    UPLOAD: { windowMs: 15 * 60 * 1000, max: 20 }, // 20 uploads per 15 min
    ACCOUNT: { windowMs: 15 * 60 * 1000, max: 5 }, // 5 sensitive account actions per 15 min
    PAYMENT: { windowMs: 15 * 60 * 1000, max: 20 }, // 20 checkout sessions per 15 min
    WEBHOOK: { windowMs: 60 * 1000, max: 300 }, // 300 provider callbacks per minute
  },

  /** Max file upload size in bytes (5MB) */
  MAX_FILE_SIZE: 5 * 1024 * 1024,

  /** Allowed image MIME types */
  ALLOWED_IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
} as const;
