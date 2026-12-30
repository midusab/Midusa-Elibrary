/**
 * Market-Friendly Dynamic Pricing & Demand-Elasticity Engine (TypeScript)
 *
 * Principles (Digital Goods / eBook Economics):
 *  1. Strict Brand Price Band: Selling prices in KES 70–105 (steps of KES 5),
 *     reference list prices in KES 85–105 (steps of KES 5).
 *  2. Forward, Mathematically Honest Discounts:
 *     - First computes a value-based List Price (anchor) from category demand
 *       and verified quality signals.
 *     - Then applies a real Demand-Elasticity Markdown to produce the actual
 *       Selling Price charged via M-Pesa.
 *     - Discount % is the exact honest percentage off the List Price — never
 *       fake or clamped into inconsistent math.
 *  3. Real Conversion Rescue: High-click, zero/low-sale books genuinely drop
 *     in selling price (toward KES 70–80) to convert price-sensitive buyers.
 *  4. Anti-Whiplash Stability: Bestseller status and price increases require
 *     real sales volume (not 1 single sale), and single-sale repricing is
 *     damped to at most +KES 5 per step so referrals aren't shocked.
 */
import { prisma } from '../config/database';
import type { BookPricingInput, BookPricingResult } from '../types';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { delCachePattern, delCache } = require('../config/redis');

export const MIN_SELLING_PRICE = 70;
export const MAX_SELLING_PRICE = 105;
export const MIN_LIST_PRICE = 85;
export const MAX_LIST_PRICE = 105;
export const MAX_DISCOUNT_PERCENT = 35; // 70 off 105 = 33.3%
export const DEFAULT_MARKET_PRICE = 90;
export const BESTSELLER_MIN_SALES = 3;

export function roundToNearestFive(
  value: number,
  min = MIN_SELLING_PRICE,
  max = MAX_SELLING_PRICE
): number {
  return Math.max(min, Math.min(max, Math.round(value / 5) * 5));
}

/**
 * Single source of truth for reconstructing the crossed-out list price
 * from stored (price, discount) so BookCard, BookDetails, Category pages,
 * SEO schema, and Admin previews always agree to the exact shilling.
 */
export function resolveDisplayOriginalPrice(
  sellingPrice: number,
  discountPercent: number
): number {
  const price = Number(sellingPrice) || 0;
  const disc = Math.min(MAX_DISCOUNT_PERCENT, Math.max(0, Number(discountPercent) || 0));
  if (price <= 0 || disc <= 0 || price >= MAX_LIST_PRICE) {
    return price;
  }
  const reconstructed = Math.round(price / (1 - disc / 100) / 5) * 5;
  return Math.min(MAX_LIST_PRICE, Math.max(price + 5, reconstructed));
}

/**
 * Compute exact honest discount percentage between listPrice and sellingPrice.
 */
export function computeHonestDiscountPercent(
  listPrice: number,
  sellingPrice: number
): number {
  if (listPrice <= sellingPrice || listPrice <= 0) return 0;
  const raw = Math.round(((listPrice - sellingPrice) / listPrice) * 100);
  return Math.min(MAX_DISCOUNT_PERCENT, Math.max(0, raw));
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
    const currentD = Number(b.discount) || 0;
    const impliedListPrice = currentP > 0 ? resolveDisplayOriginalPrice(currentP, currentD) : 0;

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

    if (cStat.soldUnits >= Math.max(3, avgCategorySales * 1.35) || cStat.soldRevenue > avgCategoryRevenue * 1.4) {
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
    rating = 4.5,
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
  const reviewCount = reviewInfo?.count || 0;

  const effectiveRating = reviewInfo?.avgRating || Number(rating) || 4.5;
  const conversionRate = bookClicks > 0 ? bookSales / bookClicks : 0;

  const catTier = catStat?.performanceTier || 'emerging';
  const anchorSource =
    catStat && catStat.soldUnits > 0
      ? `${category || 'Category'} (${catStat.soldUnits} sold, ${catStat.tierLabel})`
      : `${category || 'Category'} market benchmark`;

  // ── 1. Value-Based Reference List Price (KES 85 – 105) ────────────────────
  // Anchored on category demand & verified book quality (no large random noise).
  let rawListPrice = catTier === 'top' ? 105 : catTier === 'steady' ? 100 : 90;

  if (featured || (bestseller && bookSales >= BESTSELLER_MIN_SALES)) {
    rawListPrice += 5;
  }
  if (reviewCount >= 2 && effectiveRating >= 4.7) {
    rawListPrice += 5;
  } else if (reviewCount >= 2 && effectiveRating > 0 && effectiveRating < 3.5) {
    rawListPrice -= 5;
  }

  const listPrice = roundToNearestFive(rawListPrice, MIN_LIST_PRICE, MAX_LIST_PRICE);

  // ── 2. Demand-Elasticity Markdown (Actually Lowers Selling Price) ─────────
  // Higher elasticity (curious browsers not converting, or new discovery books)
  // receives a genuine price reduction toward KES 70–80.
  // Inelastic proven sellers command full list price (KES 100–105).
  let markdownKes = 10;
  let behaviorTier = 'Balanced Market Demand';

  if (bookSales >= 5 || (bookSales >= BESTSELLER_MIN_SALES && (conversionRate >= 0.1 || bookClicks === 0))) {
    markdownKes = 0;
    behaviorTier = `Proven Bestseller (${bookSales} sold — Full Market Value)`;
  } else if (bookSales >= 2) {
    markdownKes = 5;
    behaviorTier = `Growing Demand (${bookSales} sold — Light Loyalty Promo)`;
  } else if (bookSales === 1) {
    markdownKes = 10;
    behaviorTier = 'Early Traction (1 sold — Momentum Pricing)';
  } else if (bookClicks >= 15 && bookSales === 0) {
    markdownKes = 25;
    behaviorTier = 'High Curiosity / Price-Sensitivity Drop';
  } else if (bookClicks >= 8 && conversionRate < 0.05) {
    markdownKes = 20;
    behaviorTier = 'Conversion Rescue Discount (High Views, Low Sales)';
  } else if (bookClicks >= 3 && bookSales === 0) {
    markdownKes = 15;
    behaviorTier = 'Click-to-Purchase Conversion Nudge';
  } else if (catTier === 'emerging') {
    markdownKes = 15;
    behaviorTier = 'Emerging Category Launch Promo';
  } else if (catTier === 'steady') {
    markdownKes = 15;
    behaviorTier = 'Active Category Discovery Offer';
  } else {
    markdownKes = 10;
    behaviorTier = 'Top Category Discovery Offer';
  }

  // Subtle deterministic KES 0 or -5 tie-breaker ONLY for zero-sale discovery titles
  // so books in the same unclicked category vary naturally without overriding sales data.
  const bookHash = getBookVariationHash(bookInput);
  const discoveryNudge = bookSales === 0 && bookHash % 2 === 1 ? 5 : 0;

  // ── 3. Final Selling Price (KES 70 – 105) & Honest Discount % ─────────────
  const sellingPrice = roundToNearestFive(
    listPrice - markdownKes - discoveryNudge,
    MIN_SELLING_PRICE,
    MAX_SELLING_PRICE
  );

  // If sellingPrice ended up >= listPrice, there is no discount.
  const effectiveListPrice = sellingPrice < listPrice ? listPrice : sellingPrice;
  const discountPercent = computeHonestDiscountPercent(effectiveListPrice, sellingPrice);
  const verifiedDisplayOriginalPrice = resolveDisplayOriginalPrice(sellingPrice, discountPercent);

  const reason = `${behaviorTier} • Anchored on ${anchorSource}`;

  return {
    price: sellingPrice,
    originalPrice: verifiedDisplayOriginalPrice,
    basePrice: verifiedDisplayOriginalPrice,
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
      rating: bookInput.rating ?? (matchedBook?.rating ? Number(matchedBook.rating) : 4.5),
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
      const rawBundlePrice = sumPrice * (1 - disc / 100);
      const minFloor = Math.min(sumPrice - 5, Math.max(50, items.length * 45));
      const maxCeiling = Math.max(minFloor, sumPrice - 15);
      const newBundlePrice = Math.max(
        minFloor,
        Math.min(maxCeiling, Math.round(rawBundlePrice / 5) * 5)
      );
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
        rating: book.rating ? Number(book.rating) : 4.5,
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

/**
 * Reprice a single book after a purchase, with anti-whiplash damping:
 * never jumps a book's price upward by more than +KES 5 on a single sale.
 */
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
      rating: book.rating ? Number(book.rating) : 4.5,
      featured: Boolean(book.featured),
      bestseller: Boolean(book.bestseller),
      clicks_count: book.clicks_count || 0,
      price: book.price,
      discount: book.discount || 0,
    },
    signals
  );

  // Anti-whiplash guard: cap upward price step to +KES 5 per sale event
  const previousPrice = Number(book.price) || 0;
  let nextPrice = pricing.price;
  let nextDiscount = pricing.discount;
  if (previousPrice >= MIN_SELLING_PRICE && nextPrice > previousPrice + 5) {
    nextPrice = roundToNearestFive(previousPrice + 5, MIN_SELLING_PRICE, MAX_SELLING_PRICE);
    const listAnchor = Math.max(nextPrice, pricing.originalPrice);
    nextDiscount = computeHonestDiscountPercent(listAnchor, nextPrice);
  }

  if (previousPrice !== nextPrice || Number(book.discount || 0) !== nextDiscount) {
    await prisma.books.update({
      where: { id: book.id },
      data: {
        price: nextPrice,
        discount: nextDiscount,
        updated_at: new Date(),
      },
    });
    await syncBundlePricesWithCatalog();
    await delCachePattern('books:*');
    await delCache('admin:analytics');
  }

  return {
    ...pricing,
    price: nextPrice,
    discount: nextDiscount,
    originalPrice: resolveDisplayOriginalPrice(nextPrice, nextDiscount),
  };
}

export default {
  MIN_SELLING_PRICE,
  MAX_SELLING_PRICE,
  MIN_LIST_PRICE,
  MAX_LIST_PRICE,
  MAX_DISCOUNT_PERCENT,
  BESTSELLER_MIN_SALES,
  roundToNearestFive,
  resolveDisplayOriginalPrice,
  computeHonestDiscountPercent,
  collectBehaviorSignals,
  computeBookPricing,
  previewBookPricing,
  calculateAndApplyCatalogPricing,
  repriceSingleBookFromBehavior,
  syncBundlePricesWithCatalog,
};
