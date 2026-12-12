export const DEFAULT_BOOK_COVER =
  'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=75&w=480';

/**
 * Applies automatic CDN resizing & WebP/AVIF format negotiation for Unsplash and Cloudinary
 * cover images so mobile devices download 3-4x smaller image payloads.
 */
function optimizeCdnImageUrl(url: string, width?: number): string {
  if (!width || width <= 0) return url;
  try {
    // Cloudinary: inject f_auto,q_auto,w_<width>,c_limit after /upload/
    if (url.includes('res.cloudinary.com') && url.includes('/upload/') && !url.includes('/upload/f_auto')) {
      return url.replace('/upload/', `/upload/f_auto,q_auto,w_${width},c_limit/`);
    }
    // Unsplash: update or append w & q & auto=format
    if (url.includes('images.unsplash.com')) {
      const parsed = new URL(url);
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('fit', 'crop');
      parsed.searchParams.set('q', '75');
      parsed.searchParams.set('w', String(width));
      return parsed.toString();
    }
  } catch {
    // Fall back to original URL if malformed
  }
  return url;
}

/**
 * Resolves local and remote book cover image URLs cleanly.
 * Handles relative paths (/uploads/..., /api/upload/...),
 * replaces localhost:5000 URLs with the active production backend base,
 * upgrades insecure HTTP to HTTPS, applies responsive CDN sizing when `width` is provided,
 * and provides safe fallbacks.
 */
export function resolveCoverUrl(url?: string | null, width?: number): string {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return optimizeCdnImageUrl(DEFAULT_BOOK_COVER, width);
  }

  let trimmed = url.trim();

  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }

  const apiUrl =
    import.meta.env.VITE_API_URL ||
    (import.meta.env.PROD
      ? 'https://midusa-elibrary-api.onrender.com/api'
      : 'http://localhost:5000/api');
  const backendBase = apiUrl.replace(/\/api\/?$/, '');

  if (trimmed.includes('localhost:5000') || trimmed.includes('127.0.0.1:5000')) {
    trimmed = trimmed.replace(/^https?:\/\/(localhost|127\.0\.0\.1):5000/i, backendBase);
  }

  if (
    trimmed.startsWith('/uploads') ||
    trimmed.startsWith('uploads') ||
    trimmed.startsWith('/api/upload') ||
    trimmed.startsWith('api/upload')
  ) {
    const clean = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return `${backendBase}${clean}`;
  }

  if (
    (typeof window !== 'undefined' && window.location.protocol === 'https:') ||
    import.meta.env.PROD
  ) {
    if (trimmed.startsWith('http://') && !trimmed.includes('localhost')) {
      trimmed = trimmed.replace(/^http:\/\//i, 'https://');
    }
  }

  return optimizeCdnImageUrl(trimmed, width);
}
