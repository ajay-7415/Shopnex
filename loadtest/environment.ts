/**
 * Settings of the API under test. Import this first: the application reads its
 * environment while it loads. Mail, payment and upload credentials are blank on
 * purpose, so a developer's own .env can never reach a live service from here.
 */
export const apiEnvironment = {
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  JWT_SECRET: 'loadtest-only-secret-never-used-anywhere-else',
  JWT_ACCESS_EXPIRY: '2h',
  // Every request comes from one machine, which the rate limits would refuse.
  RATE_LIMIT_MAX_REQUESTS: '1000000000',
  // Lets the sign-in scenario present a different client address for each attempt.
  TRUST_PROXY: 'true',
  REQUIRE_VERIFIED_EMAIL: 'false',
  UNPAID_ORDER_TTL_MINUTES: '0',
  SMTP_USER: '',
  SMTP_PASS: '',
  STRIPE_SECRET_KEY: '',
  STRIPE_WEBHOOK_SECRET: '',
  CLOUDINARY_CLOUD_NAME: '',
  CLOUDINARY_API_KEY: '',
  CLOUDINARY_API_SECRET: '',
};

Object.assign(process.env, apiEnvironment);
