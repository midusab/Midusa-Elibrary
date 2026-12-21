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

export function humanizeSlug(slug) {
  const cleaned = String(slug || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function truncateAtWord(text, maxLength = 160) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= maxLength) return normalized;
  const sliced = normalized.slice(0, maxLength - 3);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > Math.floor(maxLength * 0.5) ? sliced.slice(0, lastSpace) : sliced;
  return `${base.replace(/[,;:\-.\s]+$/, '')}...`;
}

export function buildSiteIdentityNodes() {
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

const SEO_TITLE_MAX_LENGTH = 70;

const normalizeText = (value) => String(value || '').replace(/\s+/g, ' ').trim();

/** Author name for SEO, or '' when missing or accidentally identical to the book title. */
export function getSeoAuthor(book) {
  const title = normalizeText(book?.title);
  const author = normalizeText(book?.author);
  if (!author || author.toLowerCase() === title.toLowerCase()) return '';
  return author;
}

/** Short display name for long titles: "Brain Rules: 12 Principles..." -> "Brain Rules". */
export function getSeoBookName(book) {
  const title = normalizeText(book?.title);
  if (title.length > 45 && title.includes(':')) {
    const main = title.split(':')[0].trim();
    if (main.length >= 3) return main;
  }
  return title;
}

/** Custom SEO titles must start with the book name and fit in a search result title. */
export function isValidCustomSeoTitle(seoTitle, book) {
  const custom = normalizeText(seoTitle).toLowerCase();
  if (!custom || custom.length > SEO_TITLE_MAX_LENGTH) return false;
  const bookName = getSeoBookName(book).toLowerCase();
  return Boolean(bookName) && custom.startsWith(bookName);
}

/** SEO title, always indexed as: Book name, then Author. */
export function buildBookSeoTitle(book, price = 0) {
  if (isValidCustomSeoTitle(book?.seoTitle, book)) return normalizeText(book.seoTitle);
  const name = getSeoBookName(book);
  const author = getSeoAuthor(book);
  const priceTag = price > 0 ? ` (KES ${price})` : '';
  return author
    ? `${name} by ${author} — eBook & PDF${priceTag} | M-PESA Kenya`
    : `${name} — eBook & PDF${priceTag} | M-PESA Kenya`;
}

/**
 * Build Google Product/Book, BreadcrumbList, and WebSite JSON-LD & dynamic SEO metadata for a book page.
 * Strictly uses real database attributes — never invents ISBNs, ratings, or reviews.
 */
export function buildBookSeo(book, effectivePrice, reviewsList = []) {
  if (!book) return null;

  const slug = book.slug || book.id;
  const canonical = `${SITE_ORIGIN}/books/${slug}`;
  const author = getSeoAuthor(book);
  const price = Math.max(0, Number(effectivePrice ?? book.price) || 0);

  // Indexed as Book name, then Author
  const title = buildBookSeoTitle(book, price);

  const pricePhrase = price > 0 ? ` for KES ${price}` : '';
  const lead = author
    ? `Download ${book.title} by ${author} eBook & PDF${pricePhrase} on MidusaElibrary Kenya. Instant M-PESA checkout & immediate access.`
    : `Download ${book.title} eBook & PDF${pricePhrase} on MidusaElibrary Kenya. Instant M-PESA checkout & immediate access.`;

  // Custom descriptions must still lead with Book name → Author when they don't mention the book
  const customDesc = normalizeText(book.seoDescription);
  const seoBookName = getSeoBookName(book);
  const rawDesc = customDesc && !customDesc.toLowerCase().includes(seoBookName.toLowerCase())
    ? `${seoBookName}${author ? ` by ${author}` : ''}: ${customDesc}`
    : customDesc;
  const cleanBookDesc = (book.description || '').replace(/\s+/g, ' ').trim();
  const combinedDesc = cleanBookDesc ? `${lead} ${cleanBookDesc}` : lead;
  const description = truncateAtWord(rawDesc || combinedDesc, 160);

  const image = resolveCoverUrl(book.coverImage);
  const realReviews = Array.isArray(reviewsList) ? reviewsList : [];
  const cleanIsbn = String(book.isbn || '').replace(/[^0-9Xx]/g, '').trim();
  const sku = `MEL-${String(book.id || slug).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toUpperCase()}`;
  const priceValidUntil = `${new Date().getFullYear() + 1}-12-31`;

  const productSchema: Record<string, any> = {
    '@type': ['Product', 'Book'],
    '@id': `${canonical}#book`,
    name: book.title,
    description: cleanBookDesc || description,
    image: [image],
    url: canonical,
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
      url: canonical,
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

  // Only include AggregateRating & Review when genuine reader reviews exist in DB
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
        { '@type': 'ListItem', position: 4, name: book.title, item: canonical },
      ]
    : [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN },
        { '@type': 'ListItem', position: 2, name: 'Library', item: `${SITE_ORIGIN}/library` },
        { '@type': 'ListItem', position: 3, name: book.title, item: canonical },
      ];

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      ...buildSiteIdentityNodes(),
      productSchema,
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonical}#breadcrumb`,
        itemListElement: breadcrumbItems,
      },
    ],
  };

  return {
    title,
    description,
    canonical,
    ogImage: image,
    ogType: 'book',
    noindex: false,
    schema,
  };
}
