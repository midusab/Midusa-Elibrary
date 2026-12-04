import { resolveCoverUrl } from './imageUrl';

export const SITE_ORIGIN = 'https://midusaelibrary.co.ke';
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.jpg`;

export function slugify(text, maxLength = 75) {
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

export function getBookPath(book) {
  if (!book) return '/library';
  const identifier = book.slug || book.id;
  return `/books/${identifier}`;
}

export function getCategoryPath(categoryOrName, explicitSlug = '') {
  const slug = explicitSlug || (typeof categoryOrName === 'object' ? categoryOrName?.slug : '') || slugify(
    typeof categoryOrName === 'object' ? categoryOrName?.name : categoryOrName,
    60
  );
  return `/categories/${slug}`;
}

/**
 * Build Google Product/Book JSON-LD & dynamic SEO metadata for a book page.
 * Strictly uses real database attributes — never invents ISBNs, ratings, or reviews.
 */
export function buildBookSeo(book, effectivePrice, reviewsList = []) {
  if (!book) return null;

  const slug = book.slug || book.id;
  const canonical = `${SITE_ORIGIN}/books/${slug}`;
  const author = (book.author || '').trim();

  const title = book.seoTitle?.trim() || (
    author
      ? `${book.title} by ${author} | MidusaElibrary`
      : `${book.title} | MidusaElibrary`
  );

  const fallbackDesc = author
    ? `Discover ${book.title} by ${author}. Explore book details, pricing and purchase your ebook online at MidusaElibrary.`
    : `Discover ${book.title}. Explore book details, pricing and purchase your ebook online at MidusaElibrary.`;

  const rawDesc = (book.seoDescription || '').trim();
  const description = (rawDesc || (book.description
    ? `${fallbackDesc} ${book.description.replace(/\s+/g, ' ').trim()}`
    : fallbackDesc)).slice(0, 160);

  const image = resolveCoverUrl(book.coverImage);
  const price = Math.max(0, Number(effectivePrice ?? book.price) || 0);
  const realReviews = Array.isArray(reviewsList) ? reviewsList : [];

  const schema = {
    '@context': 'https://schema.org',
    '@type': ['Product', 'Book'],
    name: book.title,
    description: (book.description || description).trim(),
    image,
    url: canonical,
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
      url: canonical,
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

  // Only include AggregateRating when genuine reader reviews exist in DB
  if (realReviews.length > 0) {
    const avg = realReviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / realReviews.length;
    if (avg > 0) {
      schema.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Number(avg.toFixed(1)),
        reviewCount: realReviews.length,
      };
    }
  }

  return {
    title,
    description,
    canonical,
    ogImage: image,
    ogType: 'book',
    schema,
  };
}
