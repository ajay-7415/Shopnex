/**
 * OpenAPI 3.0 Component Schemas for ShopNex API.
 */
export const swaggerSchemas = {
  ApiResponse: {
    type: 'object',
    properties: {
      success: { type: 'boolean', example: true },
      data: { type: 'object' },
      message: { type: 'string', example: 'Operation completed successfully' },
      errors: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            field: { type: 'string', nullable: true },
            message: { type: 'string' },
            code: { type: 'string' },
          },
        },
        example: [],
      },
    },
  },
  ErrorResponse: {
    type: 'object',
    properties: {
      success: { type: 'boolean', example: false },
      data: { type: 'object', nullable: true, example: null },
      message: { type: 'string', example: 'Validation failed' },
      errors: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            field: { type: 'string', nullable: true, example: 'email' },
            message: { type: 'string', example: 'Invalid email address' },
            code: { type: 'string', example: 'INVALID_INPUT' },
          },
        },
      },
    },
  },
  User: {
    type: 'object',
    properties: {
      id: { type: 'string', example: '60d0fe4f5311236168a109ca' },
      email: { type: 'string', format: 'email', example: 'buyer@example.com' },
      role: { type: 'string', enum: ['customer', 'admin', 'vendor'], example: 'customer' },
      firstName: { type: 'string', example: 'Jane' },
      lastName: { type: 'string', example: 'Doe' },
      phone: { type: 'string', example: '+1234567890' },
      isEmailVerified: { type: 'boolean', example: true },
      isActive: { type: 'boolean', example: true },
      createdAt: { type: 'string', format: 'date-time' },
    },
  },
  Product: {
    type: 'object',
    properties: {
      id: { type: 'string', example: '60d0fe4f5311236168a109cb' },
      title: { type: 'string', example: 'Wireless Noise-Cancelling Headphones' },
      slug: { type: 'string', example: 'wireless-noise-cancelling-headphones' },
      description: { type: 'string', example: 'Premium wireless headphones with ANC' },
      price: { type: 'number', example: 199.99 },
      compareAtPrice: { type: 'number', nullable: true, example: 249.99 },
      sku: { type: 'string', example: 'TECH-WNC-001' },
      stock: { type: 'integer', example: 50 },
      category: { type: 'string', example: '60d0fe4f5311236168a109cc' },
      images: {
        type: 'array',
        items: { type: 'string' },
        example: ['https://res.cloudinary.com/demo/image/upload/v1/sample.jpg'],
      },
      status: { type: 'string', enum: ['active', 'draft', 'archived'], example: 'active' },
      ratings: {
        type: 'object',
        properties: {
          average: { type: 'number', example: 4.8 },
          count: { type: 'integer', example: 124 },
        },
      },
    },
  },
  Category: {
    type: 'object',
    properties: {
      id: { type: 'string', example: '60d0fe4f5311236168a109cc' },
      name: { type: 'string', example: 'Electronics' },
      slug: { type: 'string', example: 'electronics' },
      description: { type: 'string', example: 'Electronic devices and accessories' },
      parent: { type: 'string', nullable: true, example: null },
      level: { type: 'integer', example: 0 },
      isActive: { type: 'boolean', example: true },
    },
  },
  Cart: {
    type: 'object',
    properties: {
      id: { type: 'string', example: '60d0fe4f5311236168a109cd' },
      user: { type: 'string', example: '60d0fe4f5311236168a109ca' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            product: { type: 'string', example: '60d0fe4f5311236168a109cb' },
            quantity: { type: 'integer', example: 2 },
            unitPrice: { type: 'number', example: 199.99 },
            totalPrice: { type: 'number', example: 399.98 },
          },
        },
      },
      totalItems: { type: 'integer', example: 2 },
      subtotal: { type: 'number', example: 399.98 },
      discount: { type: 'number', example: 0 },
      total: { type: 'number', example: 399.98 },
    },
  },
  Order: {
    type: 'object',
    properties: {
      id: { type: 'string', example: '60d0fe4f5311236168a109ce' },
      orderNumber: { type: 'string', example: 'ORD-2026-88192' },
      user: { type: 'string', example: '60d0fe4f5311236168a109ca' },
      items: { type: 'array', items: { type: 'object' } },
      orderStatus: {
        type: 'string',
        enum: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'],
        example: 'pending',
      },
      paymentStatus: {
        type: 'string',
        enum: ['pending', 'completed', 'failed', 'refunded'],
        example: 'completed',
      },
      total: { type: 'number', example: 399.98 },
      createdAt: { type: 'string', format: 'date-time' },
    },
  },
  Coupon: {
    type: 'object',
    properties: {
      id: { type: 'string', example: '60d0fe4f5311236168a109cf' },
      code: { type: 'string', example: 'SUMMER20' },
      discountType: { type: 'string', enum: ['percentage', 'fixed'], example: 'percentage' },
      discountValue: { type: 'number', example: 20 },
      minOrderAmount: { type: 'number', example: 50 },
      isActive: { type: 'boolean', example: true },
      expiresAt: { type: 'string', format: 'date-time' },
    },
  },
  InventoryItem: {
    type: 'object',
    properties: {
      productId: { type: 'string', example: '60d0fe4f5311236168a109ca' },
      name: { type: 'string', example: 'Wireless Headphones' },
      sku: { type: 'string', example: 'WH-1000XM4' },
      stock: { type: 'integer', example: 45 },
      lowStockThreshold: { type: 'integer', example: 5 },
      stockStatus: {
        type: 'string',
        enum: ['in_stock', 'low_stock', 'out_of_stock'],
        example: 'in_stock',
      },
      price: { type: 'number', example: 349.99 },
      isActive: { type: 'boolean', example: true },
    },
  },
  UpdateInventoryStockRequest: {
    type: 'object',
    required: ['stock'],
    properties: {
      stock: { type: 'integer', minimum: 0, example: 50 },
      lowStockThreshold: { type: 'integer', minimum: 0, example: 10 },
    },
  },
  BulkInventoryUpdateRequest: {
    type: 'object',
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: ['stock'],
          properties: {
            productId: { type: 'string', example: '60d0fe4f5311236168a109ca' },
            sku: { type: 'string', example: 'WH-1000XM4' },
            stock: { type: 'integer', minimum: 0, example: 75 },
            lowStockThreshold: { type: 'integer', minimum: 0, example: 15 },
          },
        },
      },
    },
  },
};
