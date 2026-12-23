import { detectImageType } from '../../../src/shared/utils/imageSignature';

const pad = (bytes: number[]) => Buffer.from([...bytes, ...new Array(12).fill(0)]);

describe('detectImageType', () => {
  it.each([
    ['JPEG', [0xff, 0xd8, 0xff, 0xe0], 'image/jpeg', 'jpg'],
    ['PNG', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'image/png', 'png'],
    ['GIF87a', [0x47, 0x49, 0x46, 0x38, 0x37, 0x61], 'image/gif', 'gif'],
    ['GIF89a', [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 'image/gif', 'gif'],
    [
      'WEBP',
      [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50],
      'image/webp',
      'webp',
    ],
  ])('recognises %s', (_name, bytes, mime, ext) => {
    expect(detectImageType(pad(bytes))).toEqual({ mime, ext });
  });

  it('rejects a RIFF file that is not WEBP (for example WAV audio)', () => {
    const wav = pad([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);
    expect(detectImageType(wav)).toBeNull();
  });

  it('rejects SVG, HTML and scripts', () => {
    expect(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(detectImageType(Buffer.from('<!doctype html><script></script>'))).toBeNull();
  });

  it('rejects empty and truncated buffers', () => {
    expect(detectImageType(undefined)).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
    expect(detectImageType(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
  });
});
