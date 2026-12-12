/**
 * Customer-Behavior Dynamic Pricing & Discount Engine (TypeScript)
 *
 * Enforces selling & original prices in the KES 80–105 range (divisible by 5)
 * with non-repeating behavioral discounts (divisible by 5).
 */
import { prisma } from '../config/database';
import type { BookPricingInput, BookPricingResult } from '../types';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { delCachePattern, delCache } = require('../config/redis');

const MIN_BASE_PRICE = 80;
const MAX_BASE_PRICE = 105;
const MIN_SELLING_PRICE = 80;
const MAX_SELLING_PRICE = 105;
const DEFAULT_MARKET_PRICE = 95;

export function roundToNearestFive(
  value: number,
  min = MIN_SELLING_PRICE,
  max = MAX_SELLING_PRICE
): number {
  return Math.max(min, Math.min(max, Math.round(value / 5) * 5));
}

function getBookVariationHash(bookInput: BookPricingInput = {}): number {
  const seed = `${bookInput.id || ''}|${bookInput.title || ''}|${bookInput.author || ''}|${bookInput.category || ''}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export async function collectBehaviorSignals() {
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
    prisma.book_clicks
      .groupBy({
        by: ['book_id'],
        _count: { _all: true },
      })
      .catch(() => []),
    prisma.reviews
      .groupBy({
        by: ['book_id'],
        _count: { _all: true },
        _avg: { rating: true },
      })
      .catch(() => []),
  ]);

  const clickEventsByBook = new Map<string, number>();
  for (const row of clickCounts || []) {
    if (row.book_id) {
      clickEventsByBook.set(row.book_id, row._count?._all || 0);
    }
  }

  const reviewsByBook = new Map<string, { count: number; avgRating: number | null }>();
  for (const row of reviewStats || []) {
    if (row.book_id) {
      reviewsByBook.set(row.book_id, {
        count: row._count?._all || 0,
        avgRating: row._avg?.rating ? Number(row._avg.rating) : null,
      });
    }
  }

  const salesByBook = new Map<string, { units: number; revenue: number }>();
  const categoryBehavior = new Map<
    string,
    {
      soldUnits: number;
      soldRevenue: number;
      clicks: number;
      catalogSum: number;
      catalogCount: number;
      conversionRate?: number;
      catalogAvg?: number;
      performanceTier?: string;
      tierLabel?: string;
    }
  >();
  const authorBehavior = new Map<string, { soldUnits: number; ratingSum: number; bookCount: number }>();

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
      const bStat = salesByBook.get(bookId)!;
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
      const cStat = categoryBehavior.get(catName)!;
      cStat.soldUnits += qty;
      cStat.soldRevenue += unitPrice * qty;

      const authorKey = (item.books?.author || '').trim().toLowerCase();
      if (authorKey) {
        if (!authorBehavior.has(authorKey)) {
          authorBehavior.set(authorKey, { soldUnits: 0, ratingSum: 0, bookCount: 0 });
        }
        authorBehavior.get(authorKey)!.soldUnits += qty;
      }
    }
  }

  let catalogPriceSum = 0;
  let catalogPriceCount = 0;

  for (const b of books) {
    const catName = (b.categories?.name || 'General').trim().toLowerCase();
    if (!categoryBehavior.has(catName)) {
      categoryBehavior.set(catName, { soldUnits: 0, soldRevenue: 0, clicks: 0, catalogSum: 0, catalogCount: 0 });
    }
    const cStat = categoryBehavior.get(catName)!;
    const totalClicks = Math.max(b.clicks_count || 0, clickEventsByBook.get(b.id) || 0);
    cStat.clicks += totalClicks;

    const currentP = Number(b.price) || 0;
    const currentD = Math.min(80, Math.max(0, Number(b.discount) || 0));
    const impliedListPrice =
      currentP > 0 && currentD > 0 ? Math.round(currentP / (1 - currentD / 100)) : currentP;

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
      const aStat = authorBehavior.get(authorKey)!;
      aStat.bookCount += 1;
      aStat.ratingSum += Number(b.rating) || 4.5;
    }
  }

  const catalogAvgPrice = catalogPriceCount > 0 ? catalogPriceSum / catalogPriceCount : DEFAULT_MARKET_PRICE;
  const rawSoldAvg = storeSoldUnits > 0 ? storeSoldRevenue / storeSoldUnits : catalogAvgPrice;
  const storeSalesWeight = storeSoldUnits / (storeSoldUnits + 12);
  const storeBenchmarkPrice = rawSoldAvg * storeSalesWeight + catalogAvgPrice * (1 - storeSalesWeight);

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

export function computeBookPricing(
  bookInput: BookPricingInput,
  signals: Awaited<ReturnType<typeof collectBehaviorSignals>>
): BookPricingResult {
  const {
    id = null,
    category = 'General',
    rating = 5,
    featured = false,
    bestseller = false,
    clicks_count = 0,
  } = bookInput || {};

  const catKey = String(category || 'General').trim().toLowerCase();
  const catStat = signals.categoryBehavior.get(catKey);
  const bookSales = id ? signals.salesByBook.get(id)?.units || 0 : 0;
  const bookClicks = id
    ? Math.max(Number(clicks_count) || 0, signals.clickEventsByBook.get(id) || 0)
    : 0;
  const reviewInfo = id ? signals.reviewsByBook.get(id) : null;

  const effectiveRating = reviewInfo?.avgRating || Number(rating) || 4.5;
  const conversionRate = bookClicks > 0 ? bookSales / bookClicks : 0;

  const catTier = catStat?.performanceTier || 'emerging';
  const tierBase = catTier === 'top' ? 95 : catTier === 'steady' ? 90 : 85;
  const anchorSource =
    catStat && catStat.soldUnits > 0
      ? `${category || 'Category'} (${catStat.soldUnits} sold, ${catStat.tierLabel})`
      : `${category || 'Category'} market benchmark`;

  const bookHash = getBookVariationHash(bookInput);
  const hashSlot = ((bookHash % 5) - 2) * 5;
  let signalBoost = 0;

  if (bookSales >= 3 || (bookSales >= 2 && bookSales >= signals.avgBookSales * 2)) {
    signalBoost += 5;
  } else if (bookSales >= 1) {
    signalBoost += 5;
  }

  if (effectiveRating >= 4.7) signalBoost += 5;
  else if (effectiveRating > 0 && effectiveRating < 3.5) signalBoost -= 5;

  if (bestseller || featured) signalBoost += 5;

  const sellingPrice = roundToNearestFive(
    tierBase + hashSlot + signalBoost,
    MIN_SELLING_PRICE,
    MAX_SELLING_PRICE
  );

  let baseDiscount = 15;
  let behaviorTier = 'Balanced Market Demand';

  if (bookSales >= 2 && (conversionRate >= 0.1 || bookClicks === 0)) {
    baseDiscount = catTier === 'top' ? 5 : 10;
    behaviorTier = `Proven Seller (${bookSales} sold)`;
  } else if (bookSales === 1) {
    baseDiscount = catTier === 'top' ? 10 : 15;
    behaviorTier = 'Active Seller Momentum';
  } else if (bookClicks >= 8 && conversionRate < 0.05) {
    baseDiscount = catTier === 'emerging' ? 20 : 15;
    behaviorTier = 'High Curiosity / Price-Sensitivity Boost';
  } else if (bookClicks >= 3 && bookSales === 0) {
    baseDiscount = catTier === 'emerging' ? 20 : 15;
    behaviorTier = 'Click-to-Purchase Conversion Nudge';
  } else if (catTier === 'top') {
    baseDiscount = 10;
    behaviorTier = 'High-Demand Category Discovery';
  } else if (catTier === 'steady') {
    baseDiscount = 15;
    behaviorTier = 'Steady Category Discovery';
  } else {
    baseDiscount = 15;
    behaviorTier = 'Emerging Category Growth Promo';
  }

  const discountVariation = (((bookHash >> 3) % 3) - 1) * 5;
  const discountPercent =
    sellingPrice >= MAX_SELLING_PRICE
      ? 0
      : roundToNearestFive(baseDiscount + discountVariation, 5, 25);

  const displayOriginalPrice =
    discountPercent > 0
      ? roundToNearestFive(
          sellingPrice / (1 - discountPercent / 100),
          Math.min(MAX_BASE_PRICE, sellingPrice + 5),
          MAX_BASE_PRICE
        )
      : sellingPrice;

  const reason = `${behaviorTier} • Anchored on ${anchorSource}`;

  return {
    price: sellingPrice,
    originalPrice: displayOriginalPrice,
    basePrice: displayOriginalPrice,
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

export async function previewBookPricing(bookInput: BookPricingInput = {}): Promise<BookPricingResult> {
  const signals = await collectBehaviorSignals();
  const matchedBook = bookInput.bookId
    ? signals.books.find((b) => b.id === bookInput.bookId) || null
    : null;

  return computeBookPricing(
    {
      id: matchedBook?.id || bookInput.bookId || null,
      title: bookInput.title ?? matchedBook?.title ?? '',
      category: bookInput.category ?? matchedBook?.categories?.name ?? 'General',
      author: bookInput.author ?? matchedBook?.author ?? '',
      rating: bookInput.rating ?? (matchedBook?.rating ? Number(matchedBook.rating) : 5),
      featured: bookInput.featured ?? matchedBook?.featured ?? false,
      bestseller: bookInput.bestseller ?? matchedBook?.bestseller ?? false,
      clicks_count: matchedBook?.clicks_count ?? 0,
      price: matchedBook?.price ?? 0,
      discount: matchedBook?.discount ?? 0,
    },
    signals
  );
}

export async function syncBundlePricesWithCatalog(): Promise<void> {
  try {
    const bundles = (await prisma.$queryRawUnsafe(`
      SELECT id, discount_percent FROM public.bundles WHERE is_active = true
    `)) as Array<{ id: string; discount_percent: number }>;

    for (const b of bundles || []) {
      const items = (await prisma.$queryRawUnsafe(
        `
        SELECT bk.price
        FROM public.bundle_books bb
        JOIN public.books bk ON bk.id = bb.book_id
        WHERE bb.bundle_id = $1::uuid
      `,
        b.id
      )) as Array<{ price: number }>;

      if (!items || items.length === 0) continue;
      const sumPrice = items.reduce((s, row) => s + (Number(row.price) || 0), 0);
      const disc = Math.min(70, Math.max(5, Number(b.discount_percent) || 25));
      const newBundlePrice = Math.max(30, Math.round(sumPrice * (1 - disc / 100)));
      await prisma.$executeRawUnsafe(
        `UPDATE public.bundles SET bundle_price = $1, updated_at = NOW() WHERE id = $2::uuid`,
        newBundlePrice,
        b.id
      );
    }
  } catch {
    // Bundles table may not exist yet
  }
}

export async function calculateAndApplyCatalogPricing() {
  const signals = await collectBehaviorSignals();
  const updates = [];

  for (const book of signals.books) {
    const pricing = computeBookPricing(
      {
        id: book.id,
        title: book.title,
        category: book.categories?.name || 'General',
        author: book.author,
        rating: book.rating ? Number(book.rating) : 5,
        featured: Boolean(book.featured),
        bestseller: Boolean(book.bestseller),
        clicks_count: book.clicks_count || 0,
        price: book.price,
        discount: book.discount || 0,
      },
      signals
    );

    const changed =
      Number(book.price) !== pricing.price || Number(book.discount || 0) !== pricing.discount;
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

export async function repriceSingleBookFromBehavior(bookId?: string | null) {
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
      rating: book.rating ? Number(book.rating) : 5,
      featured: Boolean(book.featured),
      bestseller: Boolean(book.bestseller),
      clicks_count: book.clicks_count || 0,
      price: book.price,
      discount: book.discount || 0,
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

export default {
  collectBehaviorSignals,
  computeBookPricing,
  previewBookPricing,
  calculateAndApplyCatalogPricing,
  repriceSingleBookFromBehavior,
  syncBundlePricesWithCatalog,
};
