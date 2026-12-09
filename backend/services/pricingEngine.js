/**
 * Customer-Behavior Dynamic Pricing & Discount Engine
 *
 * Computes book base prices, behavioral discounts, and selling prices (in KES)
 * using real customer purchasing, click-through, category performance, and rating telemetry:
 *  - Completed order item prices & sales volume per book and per category
 *  - Category performance ranking (top-selling categories vs emerging categories)
 *  - Book & category click-to-purchase conversion rates
 *  - Author sales velocity and average ratings
 *
 * books.price stores the effective selling price (KES).
 * books.discount stores the integer discount percentage (0..40) so
 * originalPrice = Math.round(price / (1 - discount / 100)).
 * Checkout (orderController) reads books.price directly and applies any
 * active Flash Sale discount on top — ensuring 100% checkout synchronization.
 */
const { prisma } = require('../config/database');
const { delCachePattern, delCache } = require('../config/redis');

const MIN_BASE_PRICE = 80;
const MAX_BASE_PRICE = 105;
const MIN_SELLING_PRICE = 80;
const MAX_SELLING_PRICE = 105;
const DEFAULT_MARKET_PRICE = 95;

function roundToNearestFive(value, min = MIN_SELLING_PRICE, max = MAX_SELLING_PRICE) {
  return Math.max(min, Math.min(max, Math.round(value / 5) * 5));
}

function getBookVariationHash(bookInput = {}) {
  const seed = `${bookInput.id || ''}|${bookInput.title || ''}|${bookInput.author || ''}|${bookInput.category || ''}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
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

  // Incorporate catalog-wide clicks, ratings, and implied list prices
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

    const currentP = Number(b.price) || 0;
    const currentD = Math.min(80, Math.max(0, Number(b.discount) || 0));
    const impliedListPrice = currentP > 0 && currentD > 0
      ? Math.round(currentP / (1 - currentD / 100))
      : currentP;

    if (impliedListPrice > 0) {
      cStat.catalogSum += impliedListPrice;
      cStat.catalogCount += 1;
      catalogPriceSum += impliedListPrice;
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

  const catalogAvgPrice = catalogPriceCount > 0 ? catalogPriceSum / catalogPriceCount : DEFAULT_MARKET_PRICE;
  const rawSoldAvg = storeSoldUnits > 0 ? storeSoldRevenue / storeSoldUnits : catalogAvgPrice;
  // Bayesian blend so small promotional sales don't crash storewide benchmark
  const storeSalesWeight = storeSoldUnits / (storeSoldUnits + 12);
  const storeBenchmarkPrice = rawSoldAvg * storeSalesWeight + catalogAvgPrice * (1 - storeSalesWeight);

  // Score each category's performance (sales volume + conversion rate)
  const categoryCount = Math.max(1, categoryBehavior.size);
  const avgCategorySales = storeSoldUnits / categoryCount;
  const avgCategoryRevenue = storeSoldRevenue / categoryCount;

  for (const [, cStat] of categoryBehavior.entries()) {
    const conv = cStat.clicks > 0 ? cStat.soldUnits / cStat.clicks : 0;
    cStat.conversionRate = conv;
    cStat.catalogAvg = cStat.catalogCount > 0 ? cStat.catalogSum / cStat.catalogCount : storeBenchmarkPrice;

    if (cStat.soldUnits >= Math.max(2, avgCategorySales * 1.35) || cStat.soldRevenue > avgCategoryRevenue * 1.4) {
      cStat.performanceTier = 'top';
      cStat.tierLabel = 'Top-Performing Category';
    } else if (cStat.soldUnits > 0) {
      cStat.performanceTier = 'steady';
      cStat.tierLabel = 'Active Selling Category';
    } else {
      cStat.performanceTier = 'emerging';
      cStat.tierLabel = 'Emerging / Growth Category';
    }
  }

  const avgBookSales = books.length > 0 ? storeSoldUnits / books.length : 0;

  return {
    books,
    salesByBook,
    clickEventsByBook,
    reviewsByBook,
    categoryBehavior,
    authorBehavior,
    storeBenchmarkPrice,
    catalogAvgPrice,
    avgBookSales,
    totalCompletedOrders: completedOrders.length,
    totalSoldUnits: storeSoldUnits,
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
    price: existingPrice = 0,
    discount: existingDiscount = 0,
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

  // 1. Category Bayesian price anchor clamped to the 80–105 KSh range
  const rawCatAvg = catStat?.catalogAvg || signals.storeBenchmarkPrice || DEFAULT_MARKET_PRICE;
  const catCatalogAvg = Math.max(MIN_SELLING_PRICE, Math.min(MAX_SELLING_PRICE, rawCatAvg));
  let categoryAnchor = catCatalogAvg * 0.75 + Math.max(MIN_SELLING_PRICE, Math.min(MAX_SELLING_PRICE, signals.storeBenchmarkPrice || DEFAULT_MARKET_PRICE)) * 0.25;
  let anchorSource = `${category || 'Category'} market benchmark`;

  if (catStat && catStat.soldUnits > 0) {
    const catSoldAvg = catStat.soldRevenue / catStat.soldUnits;
    const boundedCatSoldAvg = Math.max(MIN_SELLING_PRICE, Math.min(MAX_SELLING_PRICE, catSoldAvg));
    const catWeight = catStat.soldUnits / (catStat.soldUnits + 6);
    const blendedCat = boundedCatSoldAvg * catWeight + catCatalogAvg * (1 - catWeight);
    categoryAnchor = blendedCat * 0.75 + DEFAULT_MARKET_PRICE * 0.25;
    anchorSource = `${category || 'Category'} (${catStat.soldUnits} sold, ${catStat.tierLabel})`;
  }

  // Respect existing book price tier within 80–105 KSh when updating an existing book
  const numExistingPrice = Number(existingPrice) || 0;
  const clampedExisting = numExistingPrice > 0
    ? Math.max(MIN_SELLING_PRICE, Math.min(MAX_SELLING_PRICE, numExistingPrice))
    : 0;

  const startingAnchor = clampedExisting > 0
    ? clampedExisting * 0.45 + categoryAnchor * 0.55
    : categoryAnchor;

  // 2. Adjust selling price using category performance, book sales, author velocity, quality,
  //    and a deterministic per-book offset so titles distribute across 80, 85, 90, 95, 100, 105
  const catTier = catStat?.performanceTier || 'emerging';
  const bookHash = getBookVariationHash(bookInput);
  let priceOffset = ((bookHash % 4) - 1) * 5; // -5, 0, +5, +10

  if (catTier === 'top') priceOffset += 5;
  else if (catTier === 'emerging') priceOffset -= 5;

  if (bookSales >= 3 || (bookSales >= 2 && bookSales >= signals.avgBookSales * 2)) {
    priceOffset += 5;
  } else if (bookSales >= 1) {
    priceOffset += 5;
  }

  if (effectiveRating >= 4.7) priceOffset += 5;
  else if (effectiveRating > 0 && effectiveRating < 3.5) priceOffset -= 5;

  if (reviewCount >= 5) priceOffset += 5;
  if (authorStat && authorStat.soldUnits >= 2) priceOffset += 5;
  if (bestseller || featured) priceOffset += 5;

  const sellingPrice = roundToNearestFive(
    startingAnchor + priceOffset,
    MIN_SELLING_PRICE,
    MAX_SELLING_PRICE
  );

  // 3. Determine behavioral discount % (divisible by 5, varied per book so values don't repeat)
  let baseDiscount = 15;
  let behaviorTier = 'Balanced Market Demand';

  if (bookSales >= 2 && (conversionRate >= 0.1 || bookClicks === 0)) {
    baseDiscount = catTier === 'top' ? 5 : 10;
    behaviorTier = `Proven Seller (${bookSales} sold)`;
  } else if (bookSales === 1) {
    baseDiscount = catTier === 'top' ? 10 : 15;
    behaviorTier = 'Active Seller Momentum';
  } else if (bookClicks >= 8 && conversionRate < 0.05) {
    baseDiscount = catTier === 'emerging' ? 25 : 20;
    behaviorTier = 'High Curiosity / Price-Sensitivity Boost';
  } else if (bookClicks >= 3 && bookSales === 0) {
    baseDiscount = catTier === 'emerging' ? 25 : 20;
    behaviorTier = 'Click-to-Purchase Conversion Nudge';
  } else if (catTier === 'top') {
    baseDiscount = 10;
    behaviorTier = 'High-Demand Category Discovery';
  } else if (catTier === 'steady') {
    baseDiscount = 15;
    behaviorTier = 'Steady Category Discovery';
  } else {
    baseDiscount = 20;
    behaviorTier = 'Emerging Category Growth Promo';
  }

  // Per-book variation (-5, 0, +5) so books in the same tier get varied, non-repeating discounts
  const discountVariation = (((bookHash >> 3) % 3) - 1) * 5;
  const discountPercent = sellingPrice >= MAX_SELLING_PRICE
    ? 0
    : roundToNearestFive(baseDiscount + discountVariation, 5, 25);

  const displayOriginalPrice = discountPercent > 0
    ? roundToNearestFive(
        sellingPrice / (1 - discountPercent / 100),
        Math.min(MAX_BASE_PRICE, sellingPrice + 5),
        MAX_BASE_PRICE
      )
    : sellingPrice;
  const basePrice = displayOriginalPrice;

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
      categoryTier: catTier,
      categorySales: catStat?.soldUnits || 0,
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
      price: matchedBook?.price ?? 0,
      discount: matchedBook?.discount ?? 0,
    },
    signals
  );
}

/**
 * Sync active Bundle Pack prices after book prices change so bundle deals stay consistent.
 */
async function syncBundlePricesWithCatalog() {
  try {
    const bundles = await prisma.$queryRawUnsafe(`
      SELECT id, discount_percent FROM public.bundles WHERE is_active = true
    `);
    for (const b of bundles || []) {
      const items = await prisma.$queryRawUnsafe(`
        SELECT bk.price
        FROM public.bundle_books bb
        JOIN public.books bk ON bk.id = bb.book_id
        WHERE bb.bundle_id = $1::uuid
      `, b.id);
      if (!items || items.length === 0) continue;
      const sumPrice = items.reduce((s, row) => s + (Number(row.price) || 0), 0);
      const disc = Math.min(70, Math.max(5, Number(b.discount_percent) || 25));
      const newBundlePrice = Math.max(30, Math.round(sumPrice * (1 - disc / 100)));
      await prisma.$executeRawUnsafe(`
        UPDATE public.bundles SET bundle_price = $1, updated_at = NOW() WHERE id = $2::uuid
      `, newBundlePrice, b.id);
    }
  } catch {
    // Bundles table may not exist yet during initial setup
  }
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
        title: book.title,
        category: book.categories?.name || 'General',
        author: book.author,
        rating: book.rating,
        featured: book.featured,
        bestseller: book.bestseller,
        clicks_count: book.clicks_count,
        price: book.price,
        discount: book.discount,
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
      category: book.categories?.name || 'General',
      previousPrice: Number(book.price) || 0,
      newPrice: pricing.price,
      previousDiscount: Number(book.discount) || 0,
      newDiscount: pricing.discount,
      changed,
      reason: pricing.reason,
      metrics: pricing.metrics,
    });
  }

  await syncBundlePricesWithCatalog();
  await delCachePattern('books:*');
  await delCachePattern('bundles:*');
  await delCache('admin:analytics');

  return {
    totalBooks: signals.books.length,
    updatedCount: updates.filter((u) => u.changed).length,
    storeBaselinePrice: Math.round(signals.storeBenchmarkPrice),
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
      title: book.title,
      category: book.categories?.name || 'General',
      author: book.author,
      rating: book.rating,
      featured: book.featured,
      bestseller: book.bestseller,
      clicks_count: book.clicks_count,
      price: book.price,
      discount: book.discount,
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
    await syncBundlePricesWithCatalog();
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
  syncBundlePricesWithCatalog,
};
