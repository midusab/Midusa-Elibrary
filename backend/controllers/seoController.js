/**
 * SEO Prerender / Metadata Controller
 * Provides crawler-ready metadata, Schema.org JSON-LD, HTTP status codes,
 * and semantic HTML snippets for Vercel dynamic SSR/prerendering.
 */
const { prisma } = require('../config/database');
const { getDiscountedPriceForBook } = require('./flashSaleController');
const {
  SITE_ORIGIN,
  DEFAULT_OG_IMAGE,
  slugify,
  escapeHtml,
  toAbsoluteUrl,
  buildSiteIdentityNodes,
  buildBookSeoPayload,
  buildCategorySeoPayload,
} = require('../utils/seo');

const isUuid = (str) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));

const PRIVATE_PREFIXES = ['/admin', '/dashboard', '/checkout', '/cart', '/wishlist', '/login', '/register'];

const LEGAL_META = {
  '/legal': {
    title: 'Legal Information | MidusaElibrary',
    description: 'Legal notices, intellectual property, and digital distribution terms for MidusaElibrary Kenya.',
  },
  '/privacy': {
    title: 'Privacy Policy | MidusaElibrary',
    description: 'How MidusaElibrary protects your account, reading history, and M-PESA transaction privacy.',
  },
  '/terms': {
    title: 'Terms of Service | MidusaElibrary',
    description: 'Terms and conditions governing digital eBook purchases and licensing on MidusaElibrary.',
  },
  '/refund-policy': {
    title: 'Refund Policy | MidusaElibrary',
    description: 'Digital eBook delivery and refund resolution policy at MidusaElibrary Kenya.',
  },
};

const getSeoPageData = async (req, res) => {
  try {
    const rawPath = String(req.query.path || '/').split('?')[0].split('#')[0];
    const cleanPath = rawPath === '/' ? '/' : (rawPath.replace(/\/+$/, '') || '/');

    // 1. Private / Non-indexable Routes
    if (PRIVATE_PREFIXES.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`))) {
      return res.json({
        statusCode: 200,
        noindex: true,
        title: 'MidusaElibrary',
        description: 'Private account and checkout area on MidusaElibrary.',
        canonicalUrl: `${SITE_ORIGIN}${cleanPath}`,
        ogType: 'website',
        ogImage: DEFAULT_OG_IMAGE,
        schema: null,
        ssrHtml: '',
      });
    }

    // 2. Book Detail Routes: /books/:slug OR legacy /book/:id
    const booksMatch = cleanPath.match(/^\/books\/([^/]+)$/);
    const legacyBookMatch = cleanPath.match(/^\/book\/([^/]+)$/);
    if (booksMatch || legacyBookMatch) {
      const identifier = decodeURIComponent((booksMatch || legacyBookMatch)[1]);
      let book = null;

      if (isUuid(identifier)) {
        book = await prisma.books.findUnique({
          where: { id: identifier },
          include: {
            categories: true,
            reviews: {
              orderBy: { created_at: 'desc' },
              take: 50,
            },
          },
        });
      } else {
        book = await prisma.books.findFirst({
          where: { slug: { equals: identifier, mode: 'insensitive' } },
          include: {
            categories: true,
            reviews: {
              orderBy: { created_at: 'desc' },
              take: 50,
            },
          },
        });
      }

      if (!book || book.is_published === false) {
        return res.json({
          statusCode: 404,
          noindex: true,
          title: 'Book Not Found | MidusaElibrary',
          description: 'The requested eBook could not be found in the MidusaElibrary catalog.',
          canonicalUrl: `${SITE_ORIGIN}${cleanPath}`,
          ogType: 'website',
          ogImage: DEFAULT_OG_IMAGE,
          schema: null,
          ssrHtml: `<main><h1>Book Not Found</h1><p>This eBook could not be found. <a href="/library">Browse MidusaElibrary</a>.</p></main>`,
        });
      }

      const basePrice = Number(book.price) || 0;
      const discountPercent = Number(book.discount) || 0;
      const originalPrice = discountPercent > 0 && basePrice < 105
        ? Math.min(105, Math.max(basePrice + 5, Math.round((basePrice / (1 - discountPercent / 100)) / 5) * 5))
        : basePrice;
      const saleInfo = await getDiscountedPriceForBook(book.id);
      const effectivePrice = (saleInfo.inSale && saleInfo.discountPercent > 0)
        ? Math.max(1, basePrice - Math.round(basePrice * (saleInfo.discountPercent / 100)))
        : basePrice;

      const formatted = {
        id: book.id,
        slug: book.slug || book.id,
        bookUrl: `${SITE_ORIGIN}/books/${book.slug || book.id}`,
        title: book.title,
        author: book.author,
        authorBio: book.author_bio || '',
        description: book.description || '',
        isbn: book.isbn || '',
        seoTitle: book.seo_title || '',
        seoDescription: book.seo_description || '',
        isPublished: book.is_published !== false,
        category: book.categories?.name || 'General',
        categorySlug: book.categories?.slug || slugify(book.categories?.name || 'general', 60),
        coverImage: book.cover_url || '',
        hasPdf: Boolean(book.pdf_url),
        price: basePrice,
        originalPrice,
        discountPercent,
        discount: discountPercent,
        rating: book.rating ? parseFloat(book.rating) : 0,
        featured: Boolean(book.featured),
        bestseller: Boolean(book.bestseller),
        clicks: book.clicks_count || 0,
        reviews: Array.isArray(book.reviews)
          ? book.reviews.map((r) => ({
              id: r.id,
              user: r.reviewer_name,
              reviewerName: r.reviewer_name,
              rating: Number(r.rating) || 5,
              comment: r.comment,
              verifiedPurchase: Boolean(r.verified_purchase),
              date: r.created_at
                ? new Date(r.created_at).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : 'Recent',
              createdAt: r.created_at,
            }))
          : [],
      };

      const seoPayload = buildBookSeoPayload(formatted, effectivePrice);

      // Fetch related published books for crawlable internal links
      const related = await prisma.books.findMany({
        where: {
          is_published: true,
          id: { not: book.id },
          ...(book.category_id ? { category_id: book.category_id } : {}),
        },
        select: { id: true, title: true, slug: true, author: true },
        take: 6,
      });

      const breadcrumbHtml = formatted.category && formatted.categorySlug
        ? `<nav aria-label="Breadcrumb"><a href="/">Home</a> &gt; <a href="/categories">Categories</a> &gt; <a href="/categories/${escapeHtml(formatted.categorySlug)}">${escapeHtml(formatted.category)}</a> &gt; <span>${escapeHtml(formatted.title)}</span></nav>`
        : `<nav aria-label="Breadcrumb"><a href="/">Home</a> &gt; <a href="/library">Library</a> &gt; <span>${escapeHtml(formatted.title)}</span></nav>`;

      const ssrHtml = `<main>
        ${breadcrumbHtml}
        <h1>${escapeHtml(formatted.title)}</h1>
        <p>By <a href="/author/${encodeURIComponent(formatted.author)}">${escapeHtml(formatted.author)}</a>${formatted.category ? ` in <a href="/categories/${escapeHtml(formatted.categorySlug)}">${escapeHtml(formatted.category)}</a>` : ''}</p>
        <img src="${escapeHtml(toAbsoluteUrl(formatted.coverImage))}" alt="${escapeHtml(formatted.title)} by ${escapeHtml(formatted.author)} eBook cover" />
        <p>Price: KES ${effectivePrice} — Instant digital download via M-PESA</p>
        <p>${escapeHtml(formatted.description || seoPayload.description)}</p>
        ${related.length > 0 ? `<section><h2>Related Books</h2><ul>${related.map((r) => `<li><a href="/books/${escapeHtml(r.slug || r.id)}">${escapeHtml(r.title)} by ${escapeHtml(r.author)}</a></li>`).join('')}</ul></section>` : ''}
      </main>`;

      const needsCanonicalRedirect = Boolean(
        book.slug && (legacyBookMatch || identifier !== book.slug)
      );

      return res.json({
        statusCode: 200,
        noindex: false,
        redirectUrl: needsCanonicalRedirect ? `${SITE_ORIGIN}/books/${book.slug}` : null,
        ...seoPayload,
        book: formatted,
        ssrHtml,
      });
    }

    // 3. Category Landing Page: /categories/:slug
    const catMatch = cleanPath.match(/^\/categories\/([^/]+)$/);
    if (catMatch) {
      const catSlug = decodeURIComponent(catMatch[1]).toLowerCase();
      const categories = await prisma.categories.findMany();
      const category = categories.find(
        (c) => (c.slug && c.slug.toLowerCase() === catSlug) || slugify(c.name, 60) === catSlug
      );

      if (!category) {
        return res.json({
          statusCode: 404,
          noindex: true,
          title: 'Category Not Found | MidusaElibrary',
          description: 'The requested eBook category could not be found.',
          canonicalUrl: `${SITE_ORIGIN}${cleanPath}`,
          ogType: 'website',
          ogImage: DEFAULT_OG_IMAGE,
          schema: null,
          ssrHtml: `<main><h1>Category Not Found</h1><p><a href="/categories">Explore all categories</a></p></main>`,
        });
      }

      const catBooks = await prisma.books.findMany({
        where: { category_id: category.id, is_published: true },
        orderBy: [{ bestseller: 'desc' }, { created_at: 'desc' }],
        take: 60,
      });

      const formattedBooks = catBooks.map((b) => ({
        id: b.id,
        slug: b.slug || b.id,
        title: b.title,
        author: b.author,
        price: b.price,
        coverImage: b.cover_url || '',
      }));

      const seoPayload = buildCategorySeoPayload(category, formattedBooks);
      const ssrHtml = `<main>
        <nav aria-label="Breadcrumb"><a href="/">Home</a> &gt; <a href="/categories">Categories</a> &gt; <span>${escapeHtml(category.name)}</span></nav>
        <h1>${escapeHtml(category.name)} eBooks</h1>
        <p>${escapeHtml(category.description || seoPayload.description)}</p>
        <ul>${formattedBooks.map((b) => `<li><a href="/books/${escapeHtml(b.slug)}">${escapeHtml(b.title)} by ${escapeHtml(b.author)} — KES ${b.price}</a></li>`).join('')}</ul>
      </main>`;

      return res.json({
        statusCode: 200,
        noindex: false,
        ...seoPayload,
        ssrHtml,
      });
    }

    // 4. Categories Index Page: /categories
    if (cleanPath === '/categories') {
      const categories = await prisma.categories.findMany({ orderBy: { name: 'asc' } });
      return res.json({
        statusCode: 200,
        noindex: false,
        title: 'eBook Categories — Psychology, Finance, Self Improvement & More | MidusaElibrary',
        description: 'Explore curated eBook categories on MidusaElibrary Kenya with instant M-PESA delivery.',
        canonicalUrl: `${SITE_ORIGIN}/categories`,
        ogType: 'website',
        ogImage: DEFAULT_OG_IMAGE,
        schema: {
          '@context': 'https://schema.org',
          '@graph': [
            ...buildSiteIdentityNodes(),
            {
              '@type': 'CollectionPage',
              name: 'eBook Categories',
              url: `${SITE_ORIGIN}/categories`,
              isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN },
                { '@type': 'ListItem', position: 2, name: 'Categories', item: `${SITE_ORIGIN}/categories` },
              ],
            },
          ],
        },
        ssrHtml: `<main><h1>Book Categories</h1><ul>${categories.map((c) => `<li><a href="/categories/${escapeHtml(c.slug || slugify(c.name, 60))}">${escapeHtml(c.name)}</a></li>`).join('')}</ul></main>`,
      });
    }

    // 5. Library Page: /library
    if (cleanPath === '/library') {
      const recentBooks = await prisma.books.findMany({
        where: { is_published: true },
        select: { id: true, title: true, slug: true, author: true, price: true },
        orderBy: { created_at: 'desc' },
        take: 40,
      });
      return res.json({
        statusCode: 200,
        noindex: false,
        title: 'eBooks for Sale in Kenya (KES 80–105) — M-PESA Instant PDF Download | MidusaElibrary',
        description: 'Browse affordable Kenyan eBooks for sale from KES 80–105 — cheaper than a second hand book store. Instant PDF download via M-PESA on Psychology, Finance, Fiction & Self-Improvement.',
        canonicalUrl: `${SITE_ORIGIN}/library`,
        ogType: 'website',
        ogImage: DEFAULT_OG_IMAGE,
        schema: {
          '@context': 'https://schema.org',
          '@graph': [
            ...buildSiteIdentityNodes(),
            {
              '@type': 'CollectionPage',
              name: 'MidusaElibrary Digital Catalog',
              url: `${SITE_ORIGIN}/library`,
              isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN },
                { '@type': 'ListItem', position: 2, name: 'Library', item: `${SITE_ORIGIN}/library` },
              ],
            },
          ],
        },
        ssrHtml: `<main><h1>MidusaElibrary Digital Book Catalog</h1><ul>${recentBooks.map((b) => `<li><a href="/books/${escapeHtml(b.slug || b.id)}">${escapeHtml(b.title)} by ${escapeHtml(b.author)} — KES ${b.price}</a></li>`).join('')}</ul></main>`,
      });
    }

    // 6. Author Page: /author/:name
    const authorMatch = cleanPath.match(/^\/author\/([^/]+)$/);
    if (authorMatch) {
      const authorName = decodeURIComponent(authorMatch[1]).trim();
      const authorBooks = await prisma.books.findMany({
        where: { is_published: true, author: { equals: authorName, mode: 'insensitive' } },
        select: { id: true, title: true, slug: true, price: true },
      });
      const canonicalUrl = `${SITE_ORIGIN}/author/${encodeURIComponent(authorName)}`;
      return res.json({
        statusCode: 200,
        noindex: false,
        title: `Books by ${authorName} | MidusaElibrary`,
        description: `Explore digital eBooks authored by ${authorName} on MidusaElibrary Kenya with instant M-PESA checkout.`,
        canonicalUrl,
        ogType: 'profile',
        ogImage: DEFAULT_OG_IMAGE,
        schema: {
          '@context': 'https://schema.org',
          '@graph': [
            ...buildSiteIdentityNodes(),
            {
              '@type': 'ProfilePage',
              name: `${authorName} Author Profile`,
              url: canonicalUrl,
              isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
              mainEntity: { '@type': 'Person', name: authorName },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN },
                { '@type': 'ListItem', position: 2, name: 'Library', item: `${SITE_ORIGIN}/library` },
                { '@type': 'ListItem', position: 3, name: authorName, item: canonicalUrl },
              ],
            },
          ],
        },
        ssrHtml: `<main><h1>Books by ${escapeHtml(authorName)}</h1><ul>${authorBooks.map((b) => `<li><a href="/books/${escapeHtml(b.slug || b.id)}">${escapeHtml(b.title)} — KES ${b.price}</a></li>`).join('')}</ul></main>`,
      });
    }

    // 7. Legal Pages
    if (LEGAL_META[cleanPath]) {
      return res.json({
        statusCode: 200,
        noindex: false,
        title: LEGAL_META[cleanPath].title,
        description: LEGAL_META[cleanPath].description,
        canonicalUrl: `${SITE_ORIGIN}${cleanPath}`,
        ogType: 'website',
        ogImage: DEFAULT_OG_IMAGE,
        schema: null,
        ssrHtml: `<main><h1>${escapeHtml(LEGAL_META[cleanPath].title)}</h1><p>${escapeHtml(LEGAL_META[cleanPath].description)}</p></main>`,
      });
    }

    // 8. Homepage: /
    if (cleanPath === '/') {
      const [featured, categories] = await Promise.all([
        prisma.books.findMany({
          where: { is_published: true },
          select: { id: true, title: true, slug: true, author: true },
          orderBy: [{ bestseller: 'desc' }, { created_at: 'desc' }],
          take: 24,
        }),
        prisma.categories.findMany({ orderBy: { name: 'asc' } }),
      ]);

      return res.json({
        statusCode: 200,
        noindex: false,
        title: "M-PESA eBooks Kenya — Kenyan eBooks for Sale (KES 80–105) | MidusaElibrary",
        description: "Buy Kenyan eBooks for sale from KES 80–105 — more affordable than any second hand book store. Instant PDF download via M-PESA: The Alchemist, Dopamine Discipline, The Let Them Theory & more.",
        canonicalUrl: `${SITE_ORIGIN}/`,
        ogType: 'website',
        ogImage: DEFAULT_OG_IMAGE,
        schema: {
          '@context': 'https://schema.org',
          '@graph': [
            ...buildSiteIdentityNodes(),
            {
              '@type': 'BookStore',
              '@id': `${SITE_ORIGIN}/#bookstore`,
              name: 'MidusaElibrary',
              url: SITE_ORIGIN,
              currenciesAccepted: 'KES',
              paymentAccepted: 'M-PESA',
              priceRange: 'KES 80 - KES 105',
              areaServed: { '@type': 'Country', name: 'Kenya' },
            },
          ],
        },
        ssrHtml: `<main><h1>MidusaElibrary — Kenya's Premier Digital eBook Store</h1><nav>${categories.map((c) => `<a href="/categories/${escapeHtml(c.slug || slugify(c.name, 60))}">${escapeHtml(c.name)}</a>`).join(' | ')}</nav><ul>${featured.map((b) => `<li><a href="/books/${escapeHtml(b.slug || b.id)}">${escapeHtml(b.title)} by ${escapeHtml(b.author)}</a></li>`).join('')}</ul></main>`,
      });
    }

    // 9. Unknown Route -> 404
    return res.json({
      statusCode: 404,
      noindex: true,
      title: 'Page Not Found | MidusaElibrary',
      description: 'The requested page could not be found on MidusaElibrary.',
      canonicalUrl: `${SITE_ORIGIN}${cleanPath}`,
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE,
      schema: null,
      ssrHtml: `<main><h1>404 — Page Not Found</h1><p><a href="/">Return Home</a></p></main>`,
    });
  } catch (error) {
    console.error('getSeoPageData error:', error);
    return res.status(500).json({ error: 'Failed to resolve page SEO metadata' });
  }
};

module.exports = { getSeoPageData };
