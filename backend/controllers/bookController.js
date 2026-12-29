const { prisma, supabase } = require('../config/database');
const { resolveSignedPdfUrl } = require('../utils/pdfAccess');
const { getCache, setCache, delCachePattern, pushAsyncTask } = require('../config/redis');
const {
  previewBookPricing,
  resolveDisplayOriginalPrice,
  MIN_SELLING_PRICE,
  MAX_SELLING_PRICE,
  MAX_DISCOUNT_PERCENT,
} = require('../services/pricingEngine');
const { slugify, generateUniqueBookSlug, sanitizeSeoTitle } = require('../utils/seo');

/**
 * Map a raw DB book row to the shape the frontend expects.
 * DB uses snake_case & category_id FK; frontend expects camelCase & category name string.
 */
function formatBook(book, includePdf = false) {
  const currentPrice = book.price || 0;
  const discountPercent = Number(book.discount) || 0;
  const originalPrice = resolveDisplayOriginalPrice(currentPrice, discountPercent);
  const slug = book.slug || book.id;

  return {
    id:             book.id,
    slug,
    bookUrl:        `https://midusaelibrary.co.ke/books/${slug}`,
    title:          book.title,
    author:         book.author,
    authorBio:      book.author_bio || '',
    description:    book.description || '',
    isbn:           book.isbn || '',
    seoTitle:       book.seo_title || '',
    seoDescription: book.seo_description || '',
    isPublished:    book.is_published !== false,
    category:       book.categories?.name || '',
    categorySlug:   book.categories?.slug || (book.categories?.name ? slugify(book.categories.name, 60) : ''),
    coverImage:     book.cover_url || '',
    pdfUrl:         includePdf ? (book.pdf_url || '') : '',
    hasPdf:         Boolean(book.pdf_url),
    price:          currentPrice,
    originalPrice,
    discountPercent,
    discount:       discountPercent,
    rating:         book.rating ? parseFloat(book.rating) : 0,
    featured:       book.featured || false,
    bestseller:     book.bestseller || false,
    clicks:         book.clicks_count || 0,
    reviews:        Array.isArray(book.reviews)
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
    createdAt:      book.created_at,
    updatedAt:      book.updated_at,
  };
}

function formatCompactBook(book) {
  const currentPrice = book.price || 0;
  const discountPercent = Number(book.discount) || 0;
  const originalPrice = resolveDisplayOriginalPrice(currentPrice, discountPercent);
  const slug = book.slug || book.id;
  const rawDesc = String(book.description || '').replace(/\s+/g, ' ').trim();
  const shortDesc = rawDesc.length > 220 ? `${rawDesc.slice(0, 217).trimEnd()}…` : rawDesc;

  return {
    id:              book.id,
    slug,
    title:           book.title,
    author:          book.author,
    description:     shortDesc,
    category:        book.categories?.name || '',
    categorySlug:    book.categories?.slug || (book.categories?.name ? slugify(book.categories.name, 60) : ''),
    coverImage:      book.cover_url || '',
    price:           currentPrice,
    originalPrice,
    discountPercent,
    discount:        discountPercent,
    rating:          book.rating ? parseFloat(book.rating) : 0,
    featured:        book.featured || false,
    bestseller:      book.bestseller || false,
    createdAt:       book.created_at,
  };
}

/** Include category and review relations in queries */
const bookInclude = {
  categories: true,
  reviews: {
    orderBy: { created_at: 'desc' },
    take: 50,
  },
};

const compactBookSelect = {
  id: true,
  slug: true,
  title: true,
  author: true,
  description: true,
  cover_url: true,
  price: true,
  discount: true,
  rating: true,
  featured: true,
  bestseller: true,
  created_at: true,
  categories: {
    select: {
      name: true,
      slug: true,
    },
  },
};

// ─── Get all books with filtering and pagination ───────────────────────────────
const getBooks = async (req, res) => {
  try {
    const {
      page      = 1,
      limit     = 10,
      category,
      search,
      minPrice,
      maxPrice,
      sortBy    = 'created_at',
      sortOrder = 'desc',
      featured,
      bestseller,
      compact,
    } = req.query;

    const cacheKey = `books:list:v2:${JSON.stringify(req.query)}`;
    const cachedData = await getCache(cacheKey);
    if (cachedData) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=30, s-maxage=120, stale-while-revalidate=600');
      return res.json(cachedData);
    }
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=30, s-maxage=120, stale-while-revalidate=600');

    const ALLOWED_SORT_FIELDS = new Set([
      'created_at', 'updated_at', 'price', 'rating', 'title', 'clicks_count', 'featured', 'bestseller',
    ]);
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(1000, Math.max(1, parseInt(limit, 10) || 10));
    const safeSortBy = ALLOWED_SORT_FIELDS.has(sortBy) ? sortBy : 'created_at';
    const safeSortOrder = String(sortOrder).toLowerCase() === 'asc' ? 'asc' : 'desc';

    const skip  = (safePage - 1) * safeLimit;
    const where = { is_published: true };

    // Category filter — look up by name
    if (category) {
      const cat = await prisma.categories.findUnique({ where: { name: category } });
      if (cat) where.category_id = cat.id;
      else      where.category_id = null; // category doesn't exist → return empty
    }

    const isCompact = compact === 'true';

    // Multi-token search across title, author, category (and description for full queries)
    const searchTokens = search
      ? String(search)
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 6)
      : [];

    if (searchTokens.length > 0) {
      where.AND = searchTokens.map((token) => ({
        OR: [
          { title: { contains: token, mode: 'insensitive' } },
          { author: { contains: token, mode: 'insensitive' } },
          { categories: { is: { name: { contains: token, mode: 'insensitive' } } } },
          ...(!isCompact ? [{ description: { contains: token, mode: 'insensitive' } }] : []),
        ],
      }));
    }

    // Price range filter (DB stores price as Int/KSh)
    if (minPrice || maxPrice) {
      where.price = {};
      if (minPrice) where.price.gte = parseInt(minPrice);
      if (maxPrice) where.price.lte = parseInt(maxPrice);
    }

    if (featured   === 'true') where.featured   = true;
    if (bestseller === 'true') where.bestseller = true;

    // When searching in compact autocomplete mode, pull slightly more candidates so we can relevance-rank
    const queryTake = isCompact && searchTokens.length > 0 ? Math.min(50, safeLimit * 5) : safeLimit;

    const [total, books] = await Promise.all([
      isCompact ? Promise.resolve(0) : prisma.books.count({ where }),
      isCompact
        ? prisma.books.findMany({
            where,
            select:  compactBookSelect,
            skip,
            take:    queryTake,
            orderBy: { [safeSortBy]: safeSortOrder },
          })
        : prisma.books.findMany({
            where,
            include: bookInclude,
            skip,
            take:    queryTake,
            orderBy: { [safeSortBy]: safeSortOrder },
          }),
    ]);

    let formattedBooks = books.map((b) => (isCompact ? formatCompactBook(b) : formatBook(b, false)));

    // Relevance-rank search results so exact & prefix title matches always appear first
    if (searchTokens.length > 0 && (!req.query.sortBy || isCompact)) {
      const qLower = String(search).trim().toLowerCase();
      formattedBooks.sort((a, b) => {
        const score = (bk) => {
          const t = (bk.title || '').toLowerCase();
          const au = (bk.author || '').toLowerCase();
          const ca = (bk.category || '').toLowerCase();
          let s = 0;
          if (t === qLower) s += 200;
          else if (t.startsWith(qLower)) s += 120;
          else if (t.includes(qLower)) s += 70;
          if (au.startsWith(qLower)) s += 50;
          else if (au.includes(qLower)) s += 25;
          if (ca.includes(qLower)) s += 15;
          if (bk.bestseller) s += 5;
          return s;
        };
        return score(b) - score(a);
      });
      if (isCompact) {
        formattedBooks = formattedBooks.slice(0, safeLimit);
      }
    }

    const resolvedTotal = isCompact ? formattedBooks.length : total;

    const result = {
      books: formattedBooks,
      pagination: {
        page:       safePage,
        limit:      safeLimit,
        total:      resolvedTotal,
        totalPages: Math.max(1, Math.ceil(resolvedTotal / safeLimit)),
      },
    };

    // Cache the result for 3 minutes (180s)
    await setCache(cacheKey, result, 180);

    res.json(result);
  } catch (error) {
    console.error('Error fetching books from database:', error.message || error);
    res.status(500).json({
      books: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
      error: 'Failed to fetch books from database',
    });
  }
};

// ─── Get ALL books including unpublished drafts (Admin only) ─────────────────
const getAdminBooks = async (req, res) => {
  try {
    const books = await prisma.books.findMany({
      include: bookInclude,
      orderBy: { created_at: 'desc' },
    });
    res.json({
      books: books.map((b) => formatBook(b, true)),
      pagination: { page: 1, limit: books.length, total: books.length, totalPages: 1 },
    });
  } catch (error) {
    console.error('Error fetching admin books:', error);
    res.status(500).json({ books: [], error: 'Failed to fetch books' });
  }
};

// ─── Get single book by ID or Slug ─────────────────────────────────────────────
const getBookById = async (req, res) => {
  try {
    const rawId = decodeURIComponent(req.params.id || '').trim();
    const cacheKey = `books:detail:${rawId}`;
    const cachedBook = await getCache(cacheKey);
    if (cachedBook) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=300');
      return res.json(cachedBook);
    }
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=300');

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId);

    let book = null;
    if (isUuid) {
      book = await prisma.books.findUnique({
        where:   { id: rawId },
        include: bookInclude,
      });
    } else {
      book = await prisma.books.findFirst({
        where: {
          slug: rawId.toLowerCase(),
        },
        include: bookInclude,
      });

      if (!book) {
        book = await prisma.books.findFirst({
          where: {
            OR: [
              { title: { equals: rawId, mode: 'insensitive' } },
              { title: { contains: rawId.replace(/-/g, ' '), mode: 'insensitive' } },
            ]
          },
          include: bookInclude,
        });
      }
    }

    if (!book || book.is_published === false) {
      return res.status(404).json({ error: 'Book not found' });
    }

    const formatted = formatBook(book);

    // If authorBio not on book, check authors table
    if (!formatted.authorBio && formatted.author) {
      try {
        const rows = await prisma.$queryRawUnsafe(`
          SELECT bio FROM public.authors WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) LIMIT 1
        `, formatted.author.trim());
        if (rows.length > 0 && rows[0].bio) {
          formatted.authorBio = rows[0].bio;
        }
      } catch (e) {}
    }

    // Cache book details for 10 minutes (600s)
    await setCache(cacheKey, formatted, 600);

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching book:', error);
    res.status(500).json({ error: 'Failed to fetch book' });
  }
};

// ─── Get author details and books by author name ─────────────────────────────
const getAuthorByName = async (req, res) => {
  try {
    const authorName = decodeURIComponent(req.params.name || '').trim();
    if (!authorName) {
      return res.status(400).json({ error: 'Author name is required' });
    }

    res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=600');

    let authorId = null;
    let bio = '';
    let avatar = '';

    try {
      const rows = await prisma.$queryRawUnsafe(`
        SELECT id, name, COALESCE(bio, '') as bio, COALESCE(avatar, '') as avatar
        FROM public.authors
        WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))
        LIMIT 1
      `, authorName);
      if (rows && rows.length > 0) {
        authorId = rows[0].id || null;
        bio = rows[0].bio || '';
        avatar = rows[0].avatar || '';
      }
    } catch (_authorQueryErr) {
      // Authors table optional or empty, ignore
    }

    // Get all books written by this author
    const authorBooks = await prisma.books.findMany({
      where: {
        is_published: true,
        author: { equals: authorName, mode: 'insensitive' }
      },
      include: bookInclude,
      orderBy: { created_at: 'desc' }
    });

    // If bio still blank, check if any book has author_bio
    if (!bio) {
      const bookWithBio = authorBooks.find((b) => b.author_bio && b.author_bio.trim().length > 0);
      if (bookWithBio) {
        bio = bookWithBio.author_bio.trim();
      }
    }

    if (!bio) {
      bio = `${authorName} is an accomplished author and specialist featured in MidusaElibrary. Browse their collection of published digital eBooks below.`;
    }

    res.json({
      success: true,
      author: {
        id: authorId,
        name: authorName,
        bio,
        avatar,
        books: authorBooks.map(formatBook)
      }
    });
  } catch (err) {
    console.error('Error fetching author details:', err);
    res.status(500).json({ error: 'Failed to fetch author profile' });
  }
};

// ─── Preview Customer-Behavior Auto Pricing (Admin only) ──────────────────────
const getPricingPreview = async (req, res) => {
  try {
    const { bookId, category, author, rating, featured, bestseller } = req.body || {};
    const pricing = await previewBookPricing({
      bookId,
      category,
      author,
      rating,
      featured,
      bestseller,
    });
    res.json({ success: true, ...pricing });
  } catch (error) {
    console.error('Error generating pricing preview:', error);
    res.status(500).json({ error: 'Failed to calculate automatic pricing preview' });
  }
};

// ─── Helper: Resolve existing biography for an author (case-insensitive) ──────
const findExistingAuthorBio = async (authorName, excludeBookId = null) => {
  const cleanName = (authorName || '').trim();
  if (!cleanName) return '';

  try {
    const authorRows = await prisma.$queryRawUnsafe(`
      SELECT COALESCE(bio, '') as bio
      FROM public.authors
      WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))
        AND TRIM(COALESCE(bio, '')) <> ''
      LIMIT 1
    `, cleanName);
    if (authorRows && authorRows.length > 0 && authorRows[0].bio.trim()) {
      return authorRows[0].bio.trim();
    }
  } catch (_err) {
    // Fallback to books table if authors table unavailable
  }

  try {
    const existingBookWithBio = await prisma.books.findFirst({
      where: {
        author: { equals: cleanName, mode: 'insensitive' },
        ...(excludeBookId ? { id: { not: excludeBookId } } : {}),
        NOT: [{ author_bio: null }, { author_bio: '' }],
      },
      select: { author_bio: true },
      orderBy: { created_at: 'desc' },
    });
    if (existingBookWithBio?.author_bio && existingBookWithBio.author_bio.trim()) {
      return existingBookWithBio.author_bio.trim();
    }
  } catch (_err) {
    // Ignore lookup error
  }

  return '';
};

// ─── Helper: Case-insensitive upsert into public.authors ──────────────────────
const upsertAuthorRecord = async (authorName, bio = '') => {
  const cleanName = (authorName || '').trim();
  const cleanBio = (bio || '').trim();
  if (!cleanName) return;

  try {
    const existingRows = await prisma.$queryRawUnsafe(`
      SELECT id, COALESCE(bio, '') as bio
      FROM public.authors
      WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))
      LIMIT 1
    `, cleanName);

    if (existingRows && existingRows.length > 0) {
      const existing = existingRows[0];
      if (cleanBio && cleanBio !== existing.bio.trim()) {
        await prisma.$executeRawUnsafe(`
          UPDATE public.authors
          SET bio = $1, updated_at = NOW()
          WHERE id = $2
        `, cleanBio, existing.id);
      }
    } else {
      await prisma.$executeRawUnsafe(`
        INSERT INTO public.authors (name, bio)
        VALUES ($1, $2)
        ON CONFLICT (name)
        DO UPDATE SET bio = CASE WHEN $2 <> '' THEN $2 ELSE public.authors.bio END, updated_at = NOW()
      `, cleanName, cleanBio);
    }
  } catch (authorErr) {
    console.warn('Author sync notice:', authorErr.message);
  }
};

// ─── Create new book (Admin only) ─────────────────────────────────────────────
const createBook = async (req, res) => {
  try {
    const {
      title,
      slug,
      author,
      authorBio      = '',
      description    = '',
      isbn           = '',
      seoTitle       = '',
      seoDescription = '',
      isPublished    = true,
      category,
      coverImage     = '',
      pdfUrl         = '',
      price,
      discount       = 0,
      autoPrice      = true,
      rating         = 0,
      featured       = false,
      bestseller     = false,
    } = req.body;

    if (!title || !author) {
      return res.status(400).json({ error: 'Title and author are required.' });
    }

    const cleanTitle = title.trim();

    // Prevent duplicate books by title
    const existingBook = await prisma.books.findFirst({
      where: {
        title: { equals: cleanTitle, mode: 'insensitive' }
      }
    });
    if (existingBook) {
      return res.status(409).json({
        error: `A book titled "${cleanTitle}" already exists in the library. Duplicate books are not allowed.`,
        code: 'DUPLICATE_BOOK'
      });
    }

    // Resolve category name → UUID (upsert with slug so new categories are SEO-ready on the fly)
    let categoryId = null;
    if (category && category.trim()) {
      const catName = category.trim();
      const cat = await prisma.categories.upsert({
        where:  { name: catName },
        update: {},
        create: {
          name: catName,
          slug: slugify(catName, 60),
          description: `Explore top ${catName} eBooks at MidusaElibrary. Instant digital download in Kenya with automated M-PESA checkout.`
        },
      });
      categoryId = cat.id;
    }

    // Generate unique SEO slug automatically (or honor custom admin slug override)
    const finalSlug = await generateUniqueBookSlug(prisma, slug && String(slug).trim() ? slug : cleanTitle);

    const shouldAutoPrice = Boolean(autoPrice) || price === undefined || price === null || price === '';
    let finalPrice;
    let finalDiscount;
    let autoPricingMeta = null;

    if (shouldAutoPrice) {
      autoPricingMeta = await previewBookPricing({
        category,
        author,
        rating,
        featured,
        bestseller,
      });
      finalPrice = autoPricingMeta.price;
      finalDiscount = autoPricingMeta.discount;
    } else {
      finalPrice = Math.max(MIN_SELLING_PRICE, Math.min(MAX_SELLING_PRICE, Math.round((parseInt(price, 10) || 90) / 5) * 5));
      finalDiscount = Math.min(MAX_DISCOUNT_PERCENT, Math.max(0, parseInt(discount, 10) || 0));
    }

    const defaultCover = 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800';
    const finalCover = (coverImage && coverImage.trim()) ? coverImage.trim() : defaultCover;
    const finalPdf = (pdfUrl && pdfUrl.trim()) ? pdfUrl.trim() : '';
    const cleanAuthor = author.trim();
    const submittedAuthorBio = (authorBio || '').trim();

    // Reuse existing author biography automatically to prevent duplication
    const existingAuthorBio = await findExistingAuthorBio(cleanAuthor);
    const resolvedAuthorBio = existingAuthorBio || submittedAuthorBio;

    const book = await prisma.books.create({
      data: {
        title:           cleanTitle,
        slug:            finalSlug,
        author:          cleanAuthor,
        author_bio:      resolvedAuthorBio,
        description:     (description || '').trim(),
        isbn:            String(isbn || '').trim(),
        seo_title:       sanitizeSeoTitle(seoTitle, { title: cleanTitle, author: cleanAuthor }),
        seo_description: String(seoDescription || '').trim(),
        is_published:    isPublished !== false,
        category_id:     categoryId,
        cover_url:       finalCover,
        pdf_url:         finalPdf,
        price:           finalPrice,
        discount:        finalDiscount,
        rating:          Math.min(5, Math.max(0, parseFloat(rating) || 5)),
        featured:        Boolean(featured),
        bestseller:      Boolean(bestseller),
      },
      include: bookInclude,
    });

    // Sync author record case-insensitively and backfill any books by this author missing a bio
    if (cleanAuthor) {
      await upsertAuthorRecord(cleanAuthor, resolvedAuthorBio);
      if (!existingAuthorBio && resolvedAuthorBio) {
        try {
          await prisma.$executeRawUnsafe(`
            UPDATE public.books
            SET author_bio = $1
            WHERE LOWER(TRIM(author)) = LOWER(TRIM($2))
              AND TRIM(COALESCE(author_bio, '')) = ''
          `, resolvedAuthorBio, cleanAuthor);
        } catch (_syncErr) {
          // Non-critical backfill
        }
      }
    }

    // Invalidate book caches
    await delCachePattern('books:*');
    await delCachePattern('categories:*');

    res.status(201).json({
      ...formatBook(book, true),
      ...(autoPricingMeta ? { autoPricing: autoPricingMeta } : {}),
    });
  } catch (error) {
    console.error('Error creating book:', error);
    res.status(500).json({ error: error.message || 'Failed to create book' });
  }
};

// ─── Update book (Admin only) ──────────────────────────────────────────────────
const updateBook = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title,
      slug,
      author,
      authorBio,
      description,
      isbn,
      seoTitle,
      seoDescription,
      isPublished,
      category,
      coverImage,
      pdfUrl,
      price,
      discount,
      autoPrice,
      rating,
      featured,
      bestseller,
    } = req.body;

    const data = {};
    if (title !== undefined) {
      const cleanTitle = title.trim();
      const existingBook = await prisma.books.findFirst({
        where: {
          title: { equals: cleanTitle, mode: 'insensitive' },
          id: { not: id }
        }
      });
      if (existingBook) {
        return res.status(409).json({
          error: `Another book titled "${cleanTitle}" already exists in the library.`,
          code: 'DUPLICATE_BOOK'
        });
      }
      data.title = cleanTitle;
    }
    if (slug !== undefined && String(slug).trim()) {
      data.slug = await generateUniqueBookSlug(prisma, String(slug).trim(), id);
    }
    if (author         !== undefined) data.author          = author.trim();
    if (authorBio      !== undefined) data.author_bio      = String(authorBio).trim();
    if (description    !== undefined) data.description     = description.trim();
    if (isbn           !== undefined) data.isbn            = String(isbn || '').trim();
    if (seoTitle       !== undefined) {
      // Enforce Book name → Author: reject author-first / paragraph-length custom SEO titles
      let titleForSeo = data.title;
      if (!titleForSeo) {
        const current = await prisma.books.findUnique({ where: { id }, select: { title: true } });
        titleForSeo = current?.title || '';
      }
      data.seo_title = sanitizeSeoTitle(seoTitle, { title: titleForSeo, author: data.author });
    }
    if (seoDescription !== undefined) data.seo_description = String(seoDescription || '').trim();
    if (isPublished    !== undefined) data.is_published    = Boolean(isPublished);
    if (coverImage     !== undefined) {
      data.cover_url = coverImage.trim() || 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800';
    }
    if (pdfUrl      !== undefined) data.pdf_url     = pdfUrl.trim();
    if (autoPrice === true || price === '') {
      const autoPricing = await previewBookPricing({
        bookId: id,
        category,
        author,
        rating,
        featured,
        bestseller,
      });
      data.price = autoPricing.price;
      data.discount = autoPricing.discount;
    } else {
      if (price       !== undefined) data.price       = Math.max(MIN_SELLING_PRICE, Math.min(MAX_SELLING_PRICE, Math.round((parseInt(price, 10) || 90) / 5) * 5));
      if (discount    !== undefined) data.discount    = Math.min(MAX_DISCOUNT_PERCENT, Math.max(0, parseInt(discount, 10) || 0));
    }
    if (rating      !== undefined) data.rating      = Math.min(5, Math.max(0, parseFloat(rating) || 5));
    if (featured    !== undefined) data.featured    = Boolean(featured);
    if (bestseller  !== undefined) data.bestseller  = Boolean(bestseller);

    // Resolve updated category name → UUID
    if (category !== undefined) {
      if (category && category.trim()) {
        const catName = category.trim();
        const cat = await prisma.categories.upsert({
          where:  { name: catName },
          update: {},
          create: {
            name: catName,
            slug: slugify(catName, 60),
            description: `Explore top ${catName} eBooks at MidusaElibrary. Instant digital download in Kenya with automated M-PESA checkout.`
          },
        });
        data.category_id = cat.id;
      } else {
        data.category_id = null;
      }
    }

    // If authorBio is blank on update, inherit existing biography for the target author
    if (data.author_bio === '' || (author !== undefined && authorBio === undefined)) {
      const lookupAuthor = data.author || author;
      if (lookupAuthor) {
        const inheritedBio = await findExistingAuthorBio(lookupAuthor, id);
        if (inheritedBio) {
          data.author_bio = inheritedBio;
        }
      }
    }

    const book = await prisma.books.update({
      where:   { id },
      data,
      include: bookInclude,
    });

    // Also update authors table case-insensitively if author or authorBio changed
    const targetAuthor = (author !== undefined ? author : book.author || '').trim();
    const targetBio = (data.author_bio !== undefined ? data.author_bio : book.author_bio || '').trim();
    if (targetAuthor) {
      await upsertAuthorRecord(targetAuthor, targetBio);
    }

    // Invalidate book caches
    await delCachePattern('books:*');
    await delCachePattern('categories:*');

    res.json(formatBook(book, true));
  } catch (error) {
    console.error('Error updating book:', error);
    res.status(500).json({ error: error.message || 'Failed to update book' });
  }
};

// ─── Delete book (Admin only) ──────────────────────────────────────────────────
const deleteBook = async (req, res) => {
  try {
    const { id } = req.params;

    const book = await prisma.books.findUnique({ where: { id } });
    if (!book) return res.status(404).json({ error: 'Book not found' });

    await prisma.books.delete({ where: { id } });

    // Invalidate book caches
    await delCachePattern('books:*');
    await delCachePattern('categories:*');

    res.json({ message: 'Book deleted successfully' });
  } catch (error) {
    console.error('Error deleting book:', error);
    res.status(500).json({ error: 'Failed to delete book' });
  }
};

// ─── Get featured books ────────────────────────────────────────────────────────
const getFeaturedBooks = async (req, res) => {
  try {
    const cacheKey = 'books:featured';
    const cached = await getCache(cacheKey);
    if (cached && Array.isArray(cached) && cached.length > 0) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=300');
      return res.json(cached);
    }
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=300');

    const books = await prisma.books.findMany({
      where:   { featured: true, is_published: true },
      include: bookInclude,
      take:    6,
      orderBy: { created_at: 'desc' },
    });

    let result = books.map(formatBook);
    if (result.length === 0) {
      // If no books are explicitly marked featured, show the latest real library books
      const recent = await prisma.books.findMany({
        where:   { is_published: true },
        include: bookInclude,
        take: 6,
        orderBy: { created_at: 'desc' },
      });
      result = recent.map(formatBook);
    }

    await setCache(cacheKey, result, 300);
    res.json(result);
  } catch (error) {
    console.error('Error fetching featured books from DB:', error.message || error);
    res.json([]);
  }
};

// ─── Get bestseller books ──────────────────────────────────────────────────────
const getBestsellerBooks = async (req, res) => {
  try {
    const cacheKey = 'books:bestsellers';
    const cached = await getCache(cacheKey);
    if (cached && Array.isArray(cached) && cached.length > 0) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=300');
      return res.json(cached);
    }
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=300');

    const books = await prisma.books.findMany({
      where:   { bestseller: true, is_published: true },
      include: bookInclude,
      take:    8,
      orderBy: { created_at: 'desc' },
    });

    let result = books.map(formatBook);
    if (result.length === 0) {
      // If no books are explicitly marked bestseller, show the top books by clicks
      const topBooks = await prisma.books.findMany({
        where:   { is_published: true },
        include: bookInclude,
        take: 8,
        orderBy: { clicks_count: 'desc' },
      });
      result = topBooks.map(formatBook);
    }

    await setCache(cacheKey, result, 300);
    res.json(result);
  } catch (error) {
    console.error('Error fetching bestseller books from DB:', error.message || error);
    res.json([]);
  }
};

// ─── Record book click / view ──────────────────────────────────────────────────
const recordBookClick = async (req, res) => {
  try {
    const { id } = req.params;
    const { visitorId, userId } = req.body || {};

    // Validate ID
    if (!id) {
      return res.status(400).json({ error: 'Book ID is required' });
    }

    // Queue async task for Redis worker
    await pushAsyncTask('record_book_click', {
      bookId: id,
      visitorId: visitorId || null,
      userId: userId || null,
      timestamp: new Date().toISOString()
    });

    res.json({ success: true, message: 'Click recorded asynchronously' });
  } catch (error) {
    console.error('Error recording book click:', error);
    res.status(500).json({ error: 'Failed to record click' });
  }
};

// ─── Verify user access to book (Backend Access Control) ──────────────────────
const verifyBookAccess = async (req, res) => {
  try {
    const { id } = req.params;
    const isUuid = (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));
    if (!id || !isUuid(id)) {
      return res.status(404).json({ error: 'Book not found' });
    }

    const book = await prisma.books.findUnique({
      where: { id },
      include: bookInclude
    });

    if (!book) {
      return res.status(404).json({ error: 'Book not found' });
    }

    // Resolve user's db id (all users, including admins, must have a verified purchase to access a book)
    let dbUserId = null;
    if (isUuid(req.user?.id)) {
      dbUserId = req.user.id;
    } else if (req.user?.email) {
      const u = await prisma.users.findUnique({ where: { email: req.user.email.toLowerCase().trim() } });
      if (u) dbUserId = u.id;
    }

    if (!dbUserId) {
      return res.status(403).json({ hasAccess: false, error: 'User account not verified' });
    }

    const purchase = await prisma.purchases.findFirst({
      where: {
        user_id: dbUserId,
        book_id: id
      },
      include: {
        orders: { select: { status: true } },
        payments: { select: { status: true, result_code: true } }
      }
    });

    if (purchase) {
      // 🔒 Reject access if linked payment or order is not completed
      if (purchase.payments && (purchase.payments.status !== 'completed' || purchase.payments.result_code !== 0)) {
        return res.status(403).json({
          hasAccess: false,
          error: 'Access denied. Purchase payment is not completed.'
        });
      }
      if (purchase.orders && (purchase.orders.status === 'failed' || purchase.orders.status === 'cancelled' || purchase.orders.status === 'pending')) {
        return res.status(403).json({
          hasAccess: false,
          error: 'Access denied. Purchase order was not completed.'
        });
      }

      const formatted = formatBook(book, true);
      if (formatted.pdfUrl) {
        formatted.pdfUrl = await resolveSignedPdfUrl(formatted.pdfUrl);
      }
      return res.json({
        hasAccess: true,
        reason: 'purchased',
        purchasedAt: purchase.created_at,
        book: formatted
      });
    }

    return res.status(403).json({
      hasAccess: false,
      error: 'Access denied. Purchase required to unlock this book.'
    });
  } catch (error) {
    console.error('Error verifying book access:', error);
    res.status(500).json({ error: 'Failed to verify book access' });
  }
};

module.exports = {
  getBooks,
  getAdminBooks,
  getBookById,
  getAuthorByName,
  verifyBookAccess,
  getPricingPreview,
  createBook,
  updateBook,
  deleteBook,
  getFeaturedBooks,
  getBestsellerBooks,
  recordBookClick,
};
