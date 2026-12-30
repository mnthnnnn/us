let cachedWebpSupport: boolean | null = null;

/**
 * Checks once on web whether canvas supports image/webp encoding.
 * iOS Safari / WebKit returns image/png or throws in expo-image-manipulator for WebP,
 * so returning false routes cleanly to JPEG without throwing.
 */
export function canEncodeWebP(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    const c = document.createElement("canvas");
    c.width = 2;
    c.height = 2;
    cachedWebpSupport = c.toDataURL("image/webp").startsWith("data:image/webp");
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}
