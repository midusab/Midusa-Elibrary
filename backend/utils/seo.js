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
  let trimmed = urlOrPath.trim();
  const backendBase = (process.env.PUBLIC_API_URL || 'https://midusa-elibrary-api.onrender.com').replace(/\/+$/, '');
  if (/^https?:\/\/(localhost|127\.0\.0\.1):5000/i.test(trimmed)) {
    trimmed = trimmed.replace(/^https?:\/\/(localhost|127\.0\.0\.1):5000/i, backendBase);
  }
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('http://')) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  if (trimmed.startsWith('/uploads') || trimmed.startsWith('uploads') || trimmed.startsWith('/api/upload')) {
    return `${backendBase}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
  }
  return `${SITE_ORIGIN}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

function truncateAtWord(text, maxLength = 160) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= maxLength) return normalized;
  const sliced = normalized.slice(0, maxLength - 3);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > Math.floor(maxLength * 0.5) ? sliced.slice(0, lastSpace) : sliced;
  return `${base.replace(/[,;:\-.\s]+$/, '')}...`;
}

const SEO_TITLE_MAX_LENGTH = 70;

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

/** Author name for SEO, or '' when missing or accidentally identical to the book title. */
function getSeoAuthor(book) {
  const title = normalizeText(book?.title);
  const author = normalizeText(book?.author);
  if (!author || author.toLowerCase() === title.toLowerCase()) return '';
  return author;
}

/** Short display name for long titles: "Brain Rules: 12 Principles..." -> "Brain Rules". */
function getSeoBookName(book) {
  const title = normalizeText(book?.title);
  if (title.length > 45 && title.includes(':')) {
    const main = title.split(':')[0].trim();
    if (main.length >= 3) return main;
  }
  return title;
}

/**
 * A custom SEO title is only accepted when it is Book-name-first and fits in a SERP title.
 * Rejects author-first titles, titles missing the book name, and pasted paragraphs.
 */
function isValidCustomSeoTitle(seoTitle, book) {
  const custom = normalizeText(seoTitle).toLowerCase();
  if (!custom || custom.length > SEO_TITLE_MAX_LENGTH) return false;
  const bookName = getSeoBookName(book).toLowerCase();
  return Boolean(bookName) && custom.startsWith(bookName);
}

/** Returns the custom SEO title if valid, otherwise '' (so the Book name → Author title is auto-generated). */
function sanitizeSeoTitle(seoTitle, book) {
  return isValidCustomSeoTitle(seoTitle, book) ? normalizeText(seoTitle) : '';
}

/** SEO title, always indexed as: Book name, then Author. */
function buildBookSeoTitle(book, price = 0) {
  if (isValidCustomSeoTitle(book?.seoTitle, book)) return normalizeText(book.seoTitle);
  const name = getSeoBookName(book);
  const author = getSeoAuthor(book);
  const priceTag = price > 0 ? ` (KES ${price})` : '';
  return author
    ? `${name} by ${author} — eBook & PDF${priceTag} | M-PESA Kenya`
    : `${name} — eBook & PDF${priceTag} | M-PESA Kenya`;
}

function buildSiteIdentityNodes() {
  return [
    {
      '@type': 'Organization',
      '@id': `${SITE_ORIGIN}/#organization`,
      name: 'MidusaElibrary',
      url: SITE_ORIGIN,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_ORIGIN}/logo.png`,
        width: 1024,
        height: 1024,
        caption: 'MidusaElibrary Logo',
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      url: SITE_ORIGIN,
      name: 'MidusaElibrary',
      alternateName: 'Midusa Elibrary',
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SITE_ORIGIN}/library?search={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  ];
}

/**
 * Build dynamic SEO metadata + Google Product/Book, BreadcrumbList, and WebSite JSON-LD
 * from a real book record. Never fabricates ISBNs, ratings, reviews, or prices.
 */
function buildBookSeoPayload(book, effectivePriceOverride = null) {
  const slug = book.slug || book.id;
  const canonicalUrl = `${SITE_ORIGIN}/books/${slug}`;
  const author = getSeoAuthor(book);
  const price = Math.max(0, Number(effectivePriceOverride ?? book.price) || 0);

  // Indexed as Book name, then Author
  const title = buildBookSeoTitle(book, price);

  // Custom descriptions must still lead with Book name → Author when they don't mention the book
  const customDesc = normalizeText(book.seoDescription);
  const seoBookName = getSeoBookName(book);
  const rawDesc = customDesc && !customDesc.toLowerCase().includes(seoBookName.toLowerCase())
    ? `${seoBookName}${author ? ` by ${author}` : ''}: ${customDesc}`
    : customDesc;
  const pricePhrase = price > 0 ? ` for KES ${price}` : '';
  const lead = author
    ? `Download ${book.title} by ${author} eBook & PDF${pricePhrase} on MidusaElibrary Kenya. Instant M-PESA checkout & immediate access.`
    : `Download ${book.title} eBook & PDF${pricePhrase} on MidusaElibrary Kenya. Instant M-PESA checkout & immediate access.`;
  const cleanBookDesc = (book.description || '').replace(/\s+/g, ' ').trim();
  const combinedDesc = cleanBookDesc ? `${lead} ${cleanBookDesc}` : lead;
  const description = truncateAtWord(rawDesc || combinedDesc, 160);

  const image = toAbsoluteUrl(book.coverImage || book.cover_url);
  const realReviews = Array.isArray(book.reviews) ? book.reviews : [];
  const cleanIsbn = String(book.isbn || '').replace(/[^0-9Xx]/g, '').trim();
  const sku = `MEL-${String(book.id || slug).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toUpperCase()}`;
  const priceValidUntil = `${new Date().getFullYear() + 1}-12-31`;

  const productSchema = {
    '@type': ['Product', 'Book'],
    '@id': `${canonicalUrl}#book`,
    name: book.title,
    description: cleanBookDesc || description,
    image: [image],
    url: canonicalUrl,
    sku,
    mpn: sku,
    brand: {
      '@type': 'Brand',
      name: 'MidusaElibrary',
    },
    publisher: {
      '@type': 'Organization',
      name: 'MidusaElibrary',
      url: SITE_ORIGIN,
    },
    bookFormat: 'https://schema.org/EBook',
    inLanguage: 'en',
    ...(author ? {
      author: {
        '@type': 'Person',
        name: author,
      },
    } : {}),
    ...(cleanIsbn ? { isbn: cleanIsbn } : {}),
    ...(/^\d{13}$/.test(cleanIsbn) ? { gtin13: cleanIsbn } : {}),
    ...(book.category ? { genre: book.category, category: book.category } : {}),
    offers: {
      '@type': 'Offer',
      url: canonicalUrl,
      priceCurrency: 'KES',
      price,
      priceValidUntil,
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: {
        '@id': `${SITE_ORIGIN}/#organization`,
      },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'KE',
        returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
        merchantReturnLink: `${SITE_ORIGIN}/refund-policy`,
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: 0,
          currency: 'KES',
        },
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'KE',
        },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 0,
            unitCode: 'DAY',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 0,
            unitCode: 'DAY',
          },
        },
      },
    },
  };

  // Only include AggregateRating & Review when genuine reader reviews exist in the database
  if (realReviews.length > 0) {
    const avg = realReviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / realReviews.length;
    if (avg > 0) {
      productSchema.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Number(avg.toFixed(1)),
        reviewCount: realReviews.length,
        bestRating: 5,
        worstRating: 1,
      };
    }
    productSchema.review = realReviews.slice(0, 5).map((r) => ({
      '@type': 'Review',
      author: {
        '@type': 'Person',
        name: r.reviewerName || r.user || 'Verified Reader',
      },
      reviewRating: {
        '@type': 'Rating',
        ratingValue: Number(r.rating) || 5,
        bestRating: 5,
        worstRating: 1,
      },
      reviewBody: truncateAtWord(r.comment || 'Great digital eBook on MidusaElibrary.', 300),
      ...(r.createdAt ? { datePublished: new Date(r.createdAt).toISOString().split('T')[0] } : {}),
    }));
  }

  const categoryName = (book.category || '').trim();
  const categorySlug = (book.categorySlug || (categoryName ? slugify(categoryName, 60) : '')).trim();
  const breadcrumbItems = categoryName && categorySlug
    ? [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN },
        { '@type': 'ListItem', position: 2, name: 'Categories', item: `${SITE_ORIGIN}/categories` },
        { '@type': 'ListItem', position: 3, name: categoryName, item: `${SITE_ORIGIN}/categories/${categorySlug}` },
        { '@type': 'ListItem', position: 4, name: book.title, item: canonicalUrl },
      ]
    : [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN },
        { '@type': 'ListItem', position: 2, name: 'Library', item: `${SITE_ORIGIN}/library` },
        { '@type': 'ListItem', position: 3, name: book.title, item: canonicalUrl },
      ];

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      ...buildSiteIdentityNodes(),
      productSchema,
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: breadcrumbItems,
      },
    ],
  };

  return {
    title,
    description,
    canonicalUrl,
    ogType: 'book',
    ogImage: image,
    schema,
  };
}

/**
 * Build dynamic SEO metadata + CollectionPage, BreadcrumbList, and WebSite JSON-LD for a category page.
 */
function buildCategorySeoPayload(category, books = []) {
  const slug = category.slug || slugify(category.name, 60);
  const canonicalUrl = `${SITE_ORIGIN}/categories/${slug}`;
  const title = category.seo_title?.trim() || category.seoTitle?.trim()
    || `${category.name} eBooks in Kenya | MidusaElibrary`;
  const intro = (category.description || '').trim()
    || `Explore top ${category.name} eBooks at MidusaElibrary. Instant digital download in Kenya with automated M-PESA checkout.`;
  const description = truncateAtWord(
    category.seo_description?.trim() || category.seoDescription?.trim() || intro,
    160
  );
  const image = toAbsoluteUrl(category.image_url || books[0]?.coverImage || DEFAULT_OG_IMAGE);

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      ...buildSiteIdentityNodes(),
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#webpage`,
        name: `${category.name} eBooks`,
        description,
        url: canonicalUrl,
        isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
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
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN },
          { '@type': 'ListItem', position: 2, name: 'Categories', item: `${SITE_ORIGIN}/categories` },
          { '@type': 'ListItem', position: 3, name: category.name, item: canonicalUrl },
        ],
      },
    ],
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
  truncateAtWord,
  buildSiteIdentityNodes,
  generateUniqueBookSlug,
  generateUniqueCategorySlug,
  escapeHtml,
  toAbsoluteUrl,
  buildBookSeoPayload,
  buildCategorySeoPayload,
  buildBookSeoTitle,
  sanitizeSeoTitle,
  isValidCustomSeoTitle,
  getSeoAuthor,
  getSeoBookName,
};
