/**
 * Detects an image's real type from its first bytes ("magic numbers") rather
 * than trusting the Content-Type the client sent with the upload.
 */
export interface DetectedImageType {
  mime: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
  ext: 'jpg' | 'png' | 'gif' | 'webp';
}

const startsWith = (buffer: Buffer, bytes: readonly number[], offset = 0): boolean =>
  buffer.length >= offset + bytes.length && bytes.every((byte, i) => buffer[offset + i] === byte);

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const GIF87 = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61];
const GIF89 = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

export function detectImageType(buffer: Buffer | undefined | null): DetectedImageType | null {
  if (!buffer || buffer.length < 12) return null;
  if (startsWith(buffer, JPEG)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (startsWith(buffer, PNG)) return { mime: 'image/png', ext: 'png' };
  if (startsWith(buffer, GIF87) || startsWith(buffer, GIF89)) {
    return { mime: 'image/gif', ext: 'gif' };
  }
  if (startsWith(buffer, RIFF) && startsWith(buffer, WEBP, 8)) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}
