import slugifyLib from 'slugify';

/**
 * Generate a URL-friendly slug from a string.
 * Appends a random suffix to ensure uniqueness.
 */
export function generateSlug(text: string): string {
  const base = slugifyLib(text, { lower: true, strict: true, trim: true });
  const suffix = Math.random().toString(36).substring(2, 8);
  return `${base}-${suffix}`;
}

/**
 * Generate a slug without random suffix.
 */
export function toSlug(text: string): string {
  return slugifyLib(text, { lower: true, strict: true, trim: true });
}
