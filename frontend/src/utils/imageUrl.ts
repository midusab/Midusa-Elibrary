export const DEFAULT_BOOK_COVER =
  'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=90&w=960';

/**
 * Applies high-clarity CDN optimization (AVIF/WebP auto format, best quality,
 * HiDPI DPR support, subtle sharpening, and responsive width) for Cloudinary & Unsplash.
 */
function optimizeCdnImageUrl(url: string, width?: number): string {
  try {
    // Cloudinary: inject crisp high-clarity transforms after /upload/
    if (
      url.includes('res.cloudinary.com') &&
      url.includes('/upload/') &&
      !url.includes('/upload/f_auto')
    ) {
      const transforms =
        width && width > 0
          ? `f_auto,q_auto:best,dpr_auto,e_sharpen:35,w_${width},c_limit`
          : `f_auto,q_auto:best,dpr_auto,e_sharpen:35`;
      return url.replace('/upload/', `/upload/${transforms}/`);
    }

    // Unsplash: high quality + HiDPI support
    if (url.includes('images.unsplash.com')) {
      const parsed = new URL(url);
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('fit', 'crop');
      parsed.searchParams.set('q', '90');
      parsed.searchParams.set('dpr', '2');
      if (width && width > 0) {
        parsed.searchParams.set('w', String(width));
      }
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
 * upgrades insecure HTTP to HTTPS, applies responsive high-clarity CDN sizing,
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

/**
 * Builds a responsive srcSet for CDN-hosted cover images so Retina/HiDPI screens
 * always receive sharp, crystal-clear artwork.
 */
export function buildCoverSrcSet(
  url?: string | null,
  widths: number[] = [400, 640, 960]
): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  if (!url.includes('res.cloudinary.com') && !url.includes('images.unsplash.com')) {
    return undefined;
  }
  return widths.map((w) => `${resolveCoverUrl(url, w)} ${w}w`).join(', ');
}
