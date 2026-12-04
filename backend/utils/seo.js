/**
 * SEO & Structured Data Utilities for MidusaElibrary
 * Centralizes slug generation, canonical URLs, metadata, and Schema.org JSON-LD.
 */
const SITE_ORIGIN = 'https://midusaelibrary.co.ke';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.jpg`;

/**
 * Convert arbitrary text into a clean, lowercase, hyphenated URL slug.
 */
function slugify(text, maxLength = 75) {
  const clean = String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!clean) return 'ebook';
  if (clean.length <= maxLength) return clean;
  const cut = clean.slice(0, maxLength);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 20 ? cut.slice(0, lastDash) : cut).replace(/-+$/, '');
}

/**
 * Generate a unique slug for a book in PostgreSQL.
 */
async function generateUniqueBookSlug(prisma, rawTitleOrSlug, excludeBookId = null) {
  const base = slugify(rawTitleOrSlug);
  let candidate = base;
  let counter = 2;

  while (true) {
    const existing = await prisma.books.findFirst({
      where: {
        slug: candidate,
        ...(excludeBookId ? { id: { not: excludeBookId } } : {}),
      },
      select: { id: true },
    });
    if (!existing) return candidate;
    candidate = `${base}-${counter}`;
    counter += 1;
  }
}

/**
 * Generate a unique slug for a category in PostgreSQL.
 */
async function generateUniqueCategorySlug(prisma, rawNameOrSlug, excludeCategoryId = null) {
  const base = slugify(rawNameOrSlug, 60);
  let candidate = base;
  let counter = 2;

  while (true) {
    const existing = await prisma.categories.findFirst({
      where: {
        slug: candidate,
        ...(excludeCategoryId ? { id: { not: excludeCategoryId } } : {}),
      },
      select: { id: true },
    });
    if (!existing) return candidate;
    candidate = `${base}-${counter}`;
    counter += 1;
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toAbsoluteUrl(urlOrPath) {
  if (!urlOrPath || typeof urlOrPath !== 'string' || !urlOrPath.trim()) {
    return DEFAULT_OG_IMAGE;
  }
  const trimmed = urlOrPath.trim();
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('http://')) {
    return trimmed.includes('localhost') ? trimmed : trimmed.replace(/^http:\/\//i, 'https://');
  }
  const backendBase = (process.env.PUBLIC_API_URL || 'https://midusa-elibrary-api.onrender.com').replace(/\/+$/, '');
  if (trimmed.startsWith('/uploads') || trimmed.startsWith('uploads') || trimmed.startsWith('/api/upload')) {
    return `${backendBase}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
  }
  return `${SITE_ORIGIN}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

/**
 * Build dynamic SEO metadata + Google Product/Book JSON-LD from a real book record.
 * Never fabricates ISBNs, ratings, reviews, or prices.
 */
function buildBookSeoPayload(book, effectivePriceOverride = null) {
  const slug = book.slug || book.id;
  const canonicalUrl = `${SITE_ORIGIN}/books/${slug}`;
  const author = (book.author || '').trim();
  const title = book.seoTitle?.trim() || (author
    ? `${book.title} by ${author} | MidusaElibrary`
    : `${book.title} | MidusaElibrary`);

  const rawDesc = (book.seoDescription || '').trim();
  const fallbackDesc = author
    ? `Discover ${book.title} by ${author}. Explore book details, pricing and purchase your ebook online at MidusaElibrary.`
    : `Discover ${book.title}. Explore book details, pricing and purchase your ebook online at MidusaElibrary.`;
  const description = (rawDesc || (book.description
    ? `${fallbackDesc} ${book.description.replace(/\s+/g, ' ').trim()}`
    : fallbackDesc)).slice(0, 160);

  const image = toAbsoluteUrl(book.coverImage || book.cover_url);
  const price = Math.max(0, Number(effectivePriceOverride ?? book.price) || 0);
  const realReviews = Array.isArray(book.reviews) ? book.reviews : [];

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': ['Product', 'Book'],
    name: book.title,
    description: (book.description || description).trim(),
    image,
    url: canonicalUrl,
    bookFormat: 'https://schema.org/EBook',
    inLanguage: 'en',
    ...(author ? {
      author: {
        '@type': 'Person',
        name: author,
      },
    } : {}),
    ...(book.isbn && String(book.isbn).trim() ? { isbn: String(book.isbn).trim() } : {}),
    ...(book.category ? { genre: book.category } : {}),
    offers: {
      '@type': 'Offer',
      url: canonicalUrl,
      priceCurrency: 'KES',
      price,
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: {
        '@type': 'Organization',
        name: 'MidusaElibrary',
        url: SITE_ORIGIN,
      },
    },
  };

  // Only include AggregateRating when genuine reader reviews exist in the database
  if (realReviews.length > 0) {
    const avg = realReviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / realReviews.length;
    if (avg > 0) {
      productSchema.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Number(avg.toFixed(1)),
        reviewCount: realReviews.length,
      };
    }
  }

  return {
    title,
    description,
    canonicalUrl,
    ogType: 'book',
    ogImage: image,
    schema: productSchema,
  };
}

/**
 * Build dynamic SEO metadata + CollectionPage JSON-LD for a category page.
 */
function buildCategorySeoPayload(category, books = []) {
  const slug = category.slug || slugify(category.name, 60);
  const canonicalUrl = `${SITE_ORIGIN}/categories/${slug}`;
  const title = category.seo_title?.trim() || category.seoTitle?.trim()
    || `${category.name} eBooks in Kenya | MidusaElibrary`;
  const intro = (category.description || '').trim()
    || `Explore curated ${category.name} eBooks at MidusaElibrary. Instant digital download in Kenya with automated M-PESA checkout.`;
  const description = (category.seo_description?.trim() || category.seoDescription?.trim() || intro).slice(0, 160);
  const image = toAbsoluteUrl(category.image_url || books[0]?.coverImage || DEFAULT_OG_IMAGE);

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${category.name} eBooks`,
    description,
    url: canonicalUrl,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: books.length,
      itemListElement: books.slice(0, 20).map((b, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: `${SITE_ORIGIN}/books/${b.slug || b.id}`,
        name: b.title,
      })),
    },
  };

  return {
    title,
    description,
    canonicalUrl,
    ogType: 'website',
    ogImage: image,
    schema,
  };
}

module.exports = {
  SITE_ORIGIN,
  DEFAULT_OG_IMAGE,
  slugify,
  generateUniqueBookSlug,
  generateUniqueCategorySlug,
  escapeHtml,
  toAbsoluteUrl,
  buildBookSeoPayload,
  buildCategorySeoPayload,
};
