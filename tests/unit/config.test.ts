import pino from 'pino';
import { REDACT_PATHS } from '../../src/shared/logger/Logger';

describe('Environment validation', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  const load = async (NODE_ENV: string, JWT_SECRET: string) => {
    jest.resetModules();
    Object.assign(process.env, { NODE_ENV, JWT_SECRET });
    return (await import('../../src/config/env')).env;
  };

  it.each(['production', 'staging'])('requires a 32 character JWT secret in %s', async (mode) => {
    await expect(load(mode, 'x'.repeat(31))).rejects.toThrow('at least 32 characters');
    await expect(load(mode, 'x'.repeat(32))).resolves.toMatchObject({ NODE_ENV: mode });
  });

  it('accepts a shorter secret in development', async () => {
    await expect(load('development', 'x'.repeat(16))).resolves.toBeDefined();
  });
});

describe('Log redaction', () => {
  it('hides credentials wherever they are logged', () => {
    const lines: string[] = [];
    const logger = pino({ redact: REDACT_PATHS }, { write: (line: string) => lines.push(line) });

    logger.info({
      password: 'hunter2',
      body: { refreshToken: 'hunter2', email: 'a@example.com' },
      req: { headers: { authorization: 'hunter2' } },
    });

    expect(lines[0]).not.toContain('hunter2');
    expect(lines[0]).toContain('a@example.com');
  });
});
