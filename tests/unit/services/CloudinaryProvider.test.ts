import { env } from '../../../src/config/env';
import { CloudinaryProvider } from '../../../src/infrastructure/storage/CloudinaryProvider';

describe('CloudinaryProvider', () => {
  const original = {
    CLOUDINARY_CLOUD_NAME: env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: env.CLOUDINARY_API_SECRET,
  };

  beforeEach(() => {
    env.CLOUDINARY_CLOUD_NAME = 'demo';
    env.CLOUDINARY_API_KEY = 'fixture-key';
    env.CLOUDINARY_API_SECRET = 'fixture-secret';
  });

  afterEach(() => {
    Object.assign(env, original);
  });

  it('uploads the image bytes and returns Cloudinary metadata', async () => {
    const fetchCloudinary = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        secure_url: 'https://res.cloudinary.com/demo/image/upload/products/image.png',
        public_id: 'products/image',
        format: 'png',
        bytes: 3,
        width: 42,
        height: 24,
      }),
    );
    const file = {
      buffer: Buffer.from([1, 2, 3]),
      originalname: 'image.png',
      mimetype: 'image/png',
    } as Express.Multer.File;
    const result = await new CloudinaryProvider().upload(file);
    const [[url, request]] = fetchCloudinary.mock.calls;
    expect(url).toBe('https://api.cloudinary.com/v1_1/demo/image/upload');
    expect(request?.method).toBe('POST');
    const form = request?.body as FormData;
    const bytes = await (form.get('file') as Blob).arrayBuffer();
    expect(Buffer.from(bytes)).toEqual(file.buffer);
    expect(form.get('folder')).toBe('products');
    expect(result).toMatchObject({ publicId: 'products/image', width: 42, height: 24, size: 3 });
  });

  it('returns false when Cloudinary reports that an image is missing', async () => {
    const fetchCloudinary = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ result: 'not found' }));
    await expect(new CloudinaryProvider().delete('products/missing')).resolves.toBe(false);
    const [[url, request]] = fetchCloudinary.mock.calls;
    expect(url).toBe('https://api.cloudinary.com/v1_1/demo/image/destroy');
    expect((request?.body as FormData).get('public_id')).toBe('products/missing');
  });
});
