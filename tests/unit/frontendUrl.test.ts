import 'reflect-metadata';

describe('Links to the storefront', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
    jest.resetModules();
  });

  const load = async (frontendUrl: string) => {
    jest.resetModules();
    process.env.APP_URL = 'https://api.example.com';
    process.env.FRONTEND_URL = frontendUrl;
    const templates = await import('../../src/infrastructure/email/emailTemplates');
    return (
      templates.renderWelcomeTemplate('Ann') +
      templates.renderOrderStatusTemplate('Ann', 'ORD-1', 'shipped')
    );
  };

  it('point at the configured storefront', async () => {
    const emails = await load('https://shop.example.com/');
    expect(emails).toContain('href="https://shop.example.com/"');
    expect(emails).toContain('href="https://shop.example.com/orders/ORD-1"');
    expect(emails).not.toContain('shopnex.store');
  });

  it('fall back to the API address', async () => {
    expect(await load('')).toContain('href="https://api.example.com/orders/ORD-1"');
  });
});
