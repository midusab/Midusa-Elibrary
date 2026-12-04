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

const MIN_BASE_PRICE = 50;
const MAX_BASE_PRICE = 2500;
const MIN_SELLING_PRICE = 30;
const DEFAULT_MARKET_PRICE = 120;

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

  // 1. Category Bayesian price anchor (guards against outlier cheap promos crashing prices)
  const catCatalogAvg = catStat?.catalogAvg || signals.storeBenchmarkPrice || DEFAULT_MARKET_PRICE;
  let categoryAnchor = catCatalogAvg * 0.75 + signals.storeBenchmarkPrice * 0.25;
  let anchorSource = `${category || 'Category'} market benchmark`;

  if (catStat && catStat.soldUnits > 0) {
    const catSoldAvg = catStat.soldRevenue / catStat.soldUnits;
    // Clamp outlier low averages to at least 60% of the category catalog average
    const boundedCatSoldAvg = Math.max(catCatalogAvg * 0.6, catSoldAvg);
    const catWeight = catStat.soldUnits / (catStat.soldUnits + 6);
    const blendedCat = boundedCatSoldAvg * catWeight + catCatalogAvg * (1 - catWeight);
    categoryAnchor = blendedCat * 0.75 + signals.storeBenchmarkPrice * 0.25;
    anchorSource = `${category || 'Category'} (${catStat.soldUnits} sold, ${catStat.tierLabel})`;
  }

  // Respect existing book price tier when updating an existing book (72% book tier + 28% category anchor)
  const numExistingPrice = Number(existingPrice) || 0;
  const numExistingDiscount = Math.min(80, Math.max(0, Number(existingDiscount) || 0));
  const existingImpliedBase = numExistingPrice > 0 && numExistingDiscount > 0
    ? Math.round(numExistingPrice / (1 - numExistingDiscount / 100))
    : numExistingPrice;

  const startingAnchor = existingImpliedBase > 0
    ? existingImpliedBase * 0.72 + categoryAnchor * 0.28
    : categoryAnchor;

  // 2. Adjust base list price using category performance, book sales, author velocity, and quality
  let multiplier = 1.0;
  const catTier = catStat?.performanceTier || 'emerging';

  // Category doing well -> higher pricing power; emerging category -> competitive entry pricing
  if (catTier === 'top') multiplier += 0.08;
  else if (catTier === 'steady') multiplier += 0.03;
  else multiplier -= 0.04;

  // Book-level sales performance
  if (bookSales >= 3 || (bookSales >= 2 && bookSales >= signals.avgBookSales * 2)) {
    multiplier += 0.12;
  } else if (bookSales >= 1) {
    multiplier += 0.05;
  }

  // Quality & social proof
  if (effectiveRating >= 4.7) multiplier += 0.06;
  else if (effectiveRating >= 4.3) multiplier += 0.03;
  else if (effectiveRating > 0 && effectiveRating < 3.5) multiplier -= 0.08;

  if (reviewCount >= 5) multiplier += 0.04;

  if (authorStat && authorStat.soldUnits >= 2) {
    multiplier += Math.min(0.12, authorStat.soldUnits * 0.025);
  }

  if (bestseller) multiplier += 0.06;
  else if (featured) multiplier += 0.03;

  const basePrice = roundToNearestFive(startingAnchor * multiplier);

  // 3. Determine behavioral discount % based on sales made, click conversion, & category tier
  let discountPercent = 0;
  let behaviorTier = 'Balanced Market Demand';

  if (bookSales >= 2 && (conversionRate >= 0.1 || bookClicks === 0)) {
    // Proven top seller — strong demand, minimal/zero discount needed
    discountPercent = catTier === 'top' ? 0 : 5;
    behaviorTier = `Proven Seller (${bookSales} sold)`;
  } else if (bookSales === 1) {
    // Active seller — light incentive to sustain velocity
    discountPercent = catTier === 'top' ? 5 : 10;
    behaviorTier = 'Active Seller Momentum';
  } else if (bookClicks >= 8 && conversionRate < 0.05) {
    // High curiosity, low conversion -> targeted price-sensitivity boost
    discountPercent = catTier === 'emerging' ? 25 : 20;
    behaviorTier = 'High Curiosity / Price-Sensitivity Boost';
  } else if (bookClicks >= 3 && bookSales === 0) {
    // Moderate views without a purchase -> conversion nudge
    discountPercent = catTier === 'emerging' ? 20 : 15;
    behaviorTier = 'Click-to-Purchase Conversion Nudge';
  } else if (catTier === 'top') {
    // Unsold title inside a high-performing category
    discountPercent = 10;
    behaviorTier = 'High-Demand Category Discovery';
  } else if (catTier === 'steady') {
    discountPercent = 12;
    behaviorTier = 'Steady Category Discovery';
  } else {
    // Unsold title in an emerging category -> stronger promo to spark first sales
    discountPercent = 15;
    behaviorTier = 'Emerging Category Growth Promo';
  }

  discountPercent = Math.max(0, Math.min(40, Math.round(discountPercent)));

  const sellingPrice = Math.max(
    MIN_SELLING_PRICE,
    Math.round(basePrice * (1 - discountPercent / 100))
  );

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
