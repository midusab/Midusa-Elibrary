/**
 * Customer-Behavior Dynamic Pricing & Discount Engine
 *
 * Computes book base prices, behavioral discounts, and selling prices (in KES)
 * using real customer purchasing, click-through, and rating telemetry:
 *  - Completed order item prices (what customers actually pay)
 *  - Book & category click-to-purchase conversion rates
 *  - Author sales velocity and average ratings
 *  - Review depth & quality signals
 *
 * books.price stores the effective selling price (KES).
 * books.discount stores the integer discount percentage (0..40) so
 * originalPrice = Math.round(price / (1 - discount / 100)).
 * Checkout (orderController) reads books.price directly and applies any
 * active Flash Sale discount on top — ensuring 100% checkout synchronization.
 */
const { prisma } = require('../config/database');
const { delCachePattern, delCache } = require('../config/redis');

const MIN_BASE_PRICE = 50;
const MAX_BASE_PRICE = 2500;
const MIN_SELLING_PRICE = 20;
const DEFAULT_MARKET_PRICE = 150;

function roundToNearestFive(value) {
  return Math.max(MIN_BASE_PRICE, Math.min(MAX_BASE_PRICE, Math.round(value / 5) * 5));
}

/**
 * Gather storewide, category, author, and book-level behavioral signals from DB.
 */
async function collectBehaviorSignals() {
  const [books, completedOrders, clickCounts, reviewStats] = await Promise.all([
    prisma.books.findMany({
      include: { categories: true },
    }),
    prisma.orders.findMany({
      where: { status: 'completed' },
      include: {
        items: {
          include: {
            books: {
              include: { categories: true },
            },
          },
        },
      },
    }),
    prisma.book_clicks.groupBy({
      by: ['book_id'],
      _count: { _all: true },
    }).catch(() => []),
    prisma.reviews.groupBy({
      by: ['book_id'],
      _count: { _all: true },
      _avg: { rating: true },
    }).catch(() => []),
  ]);

  // Map raw click events from book_clicks table
  const clickEventsByBook = new Map();
  for (const row of clickCounts || []) {
    if (row.book_id) {
      clickEventsByBook.set(row.book_id, row._count?._all || 0);
    }
  }

  // Map review stats
  const reviewsByBook = new Map();
  for (const row of reviewStats || []) {
    if (row.book_id) {
      reviewsByBook.set(row.book_id, {
        count: row._count?._all || 0,
        avgRating: row._avg?.rating ? Number(row._avg.rating) : null,
      });
    }
  }

  // Aggregate completed purchases by book, category, and author
  const salesByBook = new Map();
  const categoryBehavior = new Map();
  const authorBehavior = new Map();

  let storeSoldRevenue = 0;
  let storeSoldUnits = 0;

  for (const order of completedOrders) {
    for (const item of order.items || []) {
      const bookId = item.book_id || item.books?.id;
      const qty = Math.max(1, Number(item.quantity) || 1);
      const unitPrice = Math.max(0, Number(item.price) || Number(item.books?.price) || 0);
      if (!bookId) continue;

      if (!salesByBook.has(bookId)) {
        salesByBook.set(bookId, { units: 0, revenue: 0 });
      }
      const bStat = salesByBook.get(bookId);
      bStat.units += qty;
      bStat.revenue += unitPrice * qty;

      if (unitPrice > 0) {
        storeSoldRevenue += unitPrice * qty;
        storeSoldUnits += qty;
      }

      const catName = (item.books?.categories?.name || 'General').trim().toLowerCase();
      if (!categoryBehavior.has(catName)) {
        categoryBehavior.set(catName, { soldUnits: 0, soldRevenue: 0, clicks: 0, catalogSum: 0, catalogCount: 0 });
      }
      const cStat = categoryBehavior.get(catName);
      cStat.soldUnits += qty;
      cStat.soldRevenue += unitPrice * qty;

      const authorKey = (item.books?.author || '').trim().toLowerCase();
      if (authorKey) {
        if (!authorBehavior.has(authorKey)) {
          authorBehavior.set(authorKey, { soldUnits: 0, ratingSum: 0, bookCount: 0 });
        }
        authorBehavior.get(authorKey).soldUnits += qty;
      }
    }
  }

  // Incorporate catalog-wide clicks, ratings, and baseline prices
  let catalogPriceSum = 0;
  let catalogPriceCount = 0;

  for (const b of books) {
    const catName = (b.categories?.name || 'General').trim().toLowerCase();
    if (!categoryBehavior.has(catName)) {
      categoryBehavior.set(catName, { soldUnits: 0, soldRevenue: 0, clicks: 0, catalogSum: 0, catalogCount: 0 });
    }
    const cStat = categoryBehavior.get(catName);
    const totalClicks = Math.max(b.clicks_count || 0, clickEventsByBook.get(b.id) || 0);
    cStat.clicks += totalClicks;

    if (Number(b.price) > 0) {
      cStat.catalogSum += Number(b.price);
      cStat.catalogCount += 1;
      catalogPriceSum += Number(b.price);
      catalogPriceCount += 1;
    }

    const authorKey = (b.author || '').trim().toLowerCase();
    if (authorKey) {
      if (!authorBehavior.has(authorKey)) {
        authorBehavior.set(authorKey, { soldUnits: 0, ratingSum: 0, bookCount: 0 });
      }
      const aStat = authorBehavior.get(authorKey);
      aStat.bookCount += 1;
      aStat.ratingSum += Number(b.rating) || 4.5;
    }
  }

  const storeWeightedSoldPrice = storeSoldUnits > 0
    ? storeSoldRevenue / storeSoldUnits
    : (catalogPriceCount > 0 ? catalogPriceSum / catalogPriceCount : DEFAULT_MARKET_PRICE);

  const avgBookSales = books.length > 0 ? storeSoldUnits / books.length : 0;

  return {
    books,
    salesByBook,
    clickEventsByBook,
    reviewsByBook,
    categoryBehavior,
    authorBehavior,
    storeWeightedSoldPrice,
    avgBookSales,
    totalCompletedOrders: completedOrders.length,
  };
}

/**
 * Pure pricing computation for a single book given collected store signals.
 */
function computeBookPricing(bookInput, signals) {
  const {
    id = null,
    category = 'General',
    author = '',
    rating = 5,
    featured = false,
    bestseller = false,
    clicks_count = 0,
  } = bookInput || {};

  const catKey = String(category || 'General').trim().toLowerCase();
  const authorKey = String(author || '').trim().toLowerCase();

  const catStat = signals.categoryBehavior.get(catKey);
  const authorStat = signals.authorBehavior.get(authorKey);
  const bookSales = id ? (signals.salesByBook.get(id)?.units || 0) : 0;
  const bookClicks = id
    ? Math.max(Number(clicks_count) || 0, signals.clickEventsByBook.get(id) || 0)
    : 0;
  const reviewInfo = id ? signals.reviewsByBook.get(id) : null;

  const effectiveRating = reviewInfo?.avgRating || Number(rating) || 4.5;
  const reviewCount = reviewInfo?.count || 0;
  const conversionRate = bookClicks > 0 ? bookSales / bookClicks : 0;

  // 1. Determine behavioral category price anchor
  let anchorPrice = signals.storeWeightedSoldPrice || DEFAULT_MARKET_PRICE;
  let anchorSource = 'storewide purchasing average';

  if (catStat && catStat.soldUnits > 0) {
    const catSoldAvg = catStat.soldRevenue / catStat.soldUnits;
    anchorPrice = catSoldAvg * 0.7 + signals.storeWeightedSoldPrice * 0.3;
    anchorSource = `${category || 'Category'} completed purchases (${catStat.soldUnits} sold)`;
  } else if (catStat && catStat.catalogCount > 0) {
    const catCatalogAvg = catStat.catalogSum / catStat.catalogCount;
    anchorPrice = catCatalogAvg * 0.65 + signals.storeWeightedSoldPrice * 0.35;
    anchorSource = `${category || 'Category'} market benchmark`;
  }

  // 2. Adjust base list price using quality, author velocity, and demand elasticity
  let multiplier = 1.0;

  if (effectiveRating >= 4.7) multiplier += 0.08;
  else if (effectiveRating >= 4.3) multiplier += 0.04;
  else if (effectiveRating > 0 && effectiveRating < 3.5) multiplier -= 0.1;

  if (reviewCount >= 5) multiplier += 0.05;

  if (authorStat && authorStat.soldUnits >= 3) {
    multiplier += Math.min(0.15, authorStat.soldUnits * 0.02);
  }

  if (bestseller || (bookSales >= 3 && bookSales >= signals.avgBookSales * 1.4)) {
    multiplier += 0.1;
  } else if (featured) {
    multiplier += 0.05;
  }

  const basePrice = roundToNearestFive(anchorPrice * multiplier);

  // 3. Determine behavioral discount % based on customer conversion & curiosity
  let discountPercent = 0;
  let behaviorTier = 'Steady Market Demand';

  if (bookSales >= 3 && conversionRate >= 0.12) {
    // High conversion & proven demand — keep full value or minimal loyalty discount
    discountPercent = 0;
    behaviorTier = 'High Demand & Strong Conversion';
  } else if (bookClicks >= 8 && conversionRate < 0.05) {
    // Many customers click & inspect, few buy -> price sensitivity detected
    discountPercent = bookSales === 0 ? 25 : 20;
    behaviorTier = 'High Curiosity / Price-Sensitivity Boost';
  } else if (bookClicks >= 4 && bookSales === 0) {
    // Moderate views without a first purchase -> conversion nudge
    discountPercent = 15;
    behaviorTier = 'Discovery Conversion Nudge';
  } else if (bookSales === 0) {
    // Brand new or undiscovered title -> introductory launch discount
    discountPercent = 10;
    behaviorTier = 'New Release Introductory Offer';
  } else if (conversionRate >= 0.06) {
    discountPercent = 5;
    behaviorTier = 'Healthy Steady Conversion';
  } else {
    discountPercent = 10;
    behaviorTier = 'Balanced Engagement Discount';
  }

  // Clamp discount between 0% and 40%
  discountPercent = Math.max(0, Math.min(40, Math.round(discountPercent)));

  // Calculate effective selling price stored in books.price
  const sellingPrice = Math.max(
    MIN_SELLING_PRICE,
    Math.round(basePrice * (1 - discountPercent / 100))
  );

  // Recompute implied original price for display consistency with formatBook()
  const displayOriginalPrice = discountPercent > 0
    ? Math.round(sellingPrice / (1 - discountPercent / 100))
    : sellingPrice;

  const reason = `${behaviorTier} • Anchored on ${anchorSource}`;

  return {
    price: sellingPrice,
    originalPrice: displayOriginalPrice,
    basePrice,
    discount: discountPercent,
    reason,
    metrics: {
      salesCount: bookSales,
      clicks: bookClicks,
      conversionRate: Number((conversionRate * 100).toFixed(1)),
      effectiveRating: Number(effectiveRating.toFixed(1)),
    },
  };
}

/**
 * Preview automatic customer-behavior pricing for a new or existing book (without DB write).
 */
async function previewBookPricing(bookInput = {}) {
  const signals = await collectBehaviorSignals();
  let matchedBook = null;

  if (bookInput.bookId) {
    matchedBook = signals.books.find((b) => b.id === bookInput.bookId) || null;
  }

  return computeBookPricing(
    {
      id: matchedBook?.id || bookInput.bookId || null,
      category: bookInput.category ?? matchedBook?.categories?.name ?? 'General',
      author: bookInput.author ?? matchedBook?.author ?? '',
      rating: bookInput.rating ?? matchedBook?.rating ?? 5,
      featured: bookInput.featured ?? matchedBook?.featured ?? false,
      bestseller: bookInput.bestseller ?? matchedBook?.bestseller ?? false,
      clicks_count: matchedBook?.clicks_count ?? 0,
    },
    signals
  );
}

/**
 * Automatically price & discount ALL books in the catalog based on live customer behavior.
 */
async function calculateAndApplyCatalogPricing() {
  const signals = await collectBehaviorSignals();
  const updates = [];

  for (const book of signals.books) {
    const pricing = computeBookPricing(
      {
        id: book.id,
        category: book.categories?.name || 'General',
        author: book.author,
        rating: book.rating,
        featured: book.featured,
        bestseller: book.bestseller,
        clicks_count: book.clicks_count,
      },
      signals
    );

    const changed = Number(book.price) !== pricing.price || Number(book.discount || 0) !== pricing.discount;
    if (changed) {
      await prisma.books.update({
        where: { id: book.id },
        data: {
          price: pricing.price,
          discount: pricing.discount,
          updated_at: new Date(),
        },
      });
    }

    updates.push({
      id: book.id,
      title: book.title,
      previousPrice: Number(book.price) || 0,
      newPrice: pricing.price,
      previousDiscount: Number(book.discount) || 0,
      newDiscount: pricing.discount,
      changed,
      reason: pricing.reason,
    });
  }

  await delCachePattern('books:*');
  await delCache('admin:analytics');

  return {
    totalBooks: signals.books.length,
    updatedCount: updates.filter((u) => u.changed).length,
    storeBaselinePrice: Math.round(signals.storeWeightedSoldPrice),
    completedOrdersAnalyzed: signals.totalCompletedOrders,
    books: updates,
  };
}

/**
 * Re-evaluate a single book's behavior-driven price/discount (safe non-blocking helper).
 */
async function repriceSingleBookFromBehavior(bookId) {
  if (!bookId) return null;
  const signals = await collectBehaviorSignals();
  const book = signals.books.find((b) => b.id === bookId);
  if (!book) return null;

  const pricing = computeBookPricing(
    {
      id: book.id,
      category: book.categories?.name || 'General',
      author: book.author,
      rating: book.rating,
      featured: book.featured,
      bestseller: book.bestseller,
      clicks_count: book.clicks_count,
    },
    signals
  );

  if (Number(book.price) !== pricing.price || Number(book.discount || 0) !== pricing.discount) {
    await prisma.books.update({
      where: { id: book.id },
      data: {
        price: pricing.price,
        discount: pricing.discount,
        updated_at: new Date(),
      },
    });
    await delCachePattern('books:*');
    await delCache('admin:analytics');
  }

  return pricing;
}

module.exports = {
  collectBehaviorSignals,
  computeBookPricing,
  previewBookPricing,
  calculateAndApplyCatalogPricing,
  repriceSingleBookFromBehavior,
};
