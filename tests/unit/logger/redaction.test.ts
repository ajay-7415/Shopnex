import pino from 'pino';
import { Writable } from 'stream';
import { REDACT_PATHS } from '../../../src/shared/logger/Logger';

function captureLogger() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });
  const log = pino({ redact: { paths: REDACT_PATHS, censor: '[REDACTED]' } }, stream);
  return { log, lines };
}

describe('logger redaction', () => {
  it('hides credentials anywhere one level deep', () => {
    const { log, lines } = captureLogger();
    log.info(
      {
        user: { email: 'a@example.com', password: 'hunter22', refreshToken: 'r1' },
        body: { currentPassword: 'old', newPassword: 'new', token: 'reset' },
        payment: { card: '4242424242424242', cvc: '123' },
      },
      'test',
    );

    const out = lines.join('');
    for (const secret of ['hunter22', '"r1"', '"old"', '"new"', '"reset"', '4242', '"123"']) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain('a@example.com');
    expect(out).toContain('[REDACTED]');
  });

  it('hides the Authorization header and cookies on logged requests', () => {
    const { log, lines } = captureLogger();
    log.info({ req: { headers: { authorization: 'Bearer abc', cookie: 'sid=1', host: 'x' } } });

    const out = lines.join('');
    expect(out).not.toContain('Bearer abc');
    expect(out).not.toContain('sid=1');
    expect(out).toContain('"host":"x"');
  });
});
