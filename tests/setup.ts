process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-super-secret-jwt-key-for-testing-only-12345';
process.env.MONGODB_URI = 'mongodb://localhost:27017/shopnex-test';
process.env.LOG_LEVEL = 'fatal';

import 'reflect-metadata';
import '../src/container';

jest.setTimeout(60000);

