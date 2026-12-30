/**
 * Smart eBook Bundle Recommendation & Pricing Engine (TypeScript)
 *
 * Replaces single-strategy category-only bundling with a multi-strategy
 * merchandising engine tailored for digital eBooks:
 *  1. Co-Purchase Affinity ("Frequently Bought Together" from orders & repeat buyers)
 *  2. Anchor + Discovery Category Packs (1 proven bestseller + high-interest companions,
 *     with author diversity)
 *  3. Author Spotlight Collections (multi-title authors with strong engagement)
 *  4. Cross-Category Bestsellers Starter Pack (flagship storewide pack)
 *
 * Guarantees:
 *  - Only published books with valid prices are bundled
 *  - Jaccard overlap guard prevents near-duplicate bundles (>= 67% shared books)
 *  - Clean KES 5 pricing grid with size-tiered discounts and guaranteed minimum savings
 */
import { prisma } from '../config/database';
import { collectBehaviorSignals } from './pricingEngine';

export interface SmartBundleCandidate {
  strategy: 'co_purchase' | 'category_anchor_discovery' | 'author_collection' | 'cross_category_flagship';
  title: string;
  description: string;
  category: string;
  bookIds: string[];
  totalIndividualPrice: number;
  bundlePrice: number;
  discountPercent: number;
  featured: boolean;
  score: number;
}

export interface BundlePriceComputation {
  bundlePrice: number;
  discountPercent: number;
  savings: number;
}

const MIN_BUNDLE_BOOKS = 2;
const MAX_JACCARD_OVERLAP = 0.66; // Reject if >= 2/3 of books already exist together in another bundle
const MAX_NEW_BUNDLES_PER_RUN = 5;

/**
 * Round a KES amount to the nearest KES 5 step within [min, max].
 */
function roundToFive(value: number, min: number, max: number): number {
  const rounded = Math.round(value / 5) * 5;
  return Math.max(min, Math.min(max, rounded));
}

/**
 * Compute clean KES-5-aligned bundle price with size-tiered discounts,
 * minimum savings guarantee, and floor protection.
 */
export function computeSmartBundlePrice(
  totalIndividualPrice: number,
  bookCount: number,
  options: {
    targetDiscountPercent?: number;
    hasDiscoveryBooks?: boolean;
    isTopTier?: boolean;
  } = {}
): BundlePriceComputation {
  const total = Math.max(0, Math.round(Number(totalIndividualPrice) || 0));
  const count = Math.max(MIN_BUNDLE_BOOKS, Math.round(Number(bookCount) || 2));

  if (total <= 0) {
    return { bundlePrice: 50, discountPercent: 20, savings: 0 };
  }

  // Size-tiered base discount: larger packs reward buyers with deeper per-book savings
  let baseDiscount = count >= 4 ? 32 : count === 3 ? 25 : 18;
  if (typeof options.targetDiscountPercent === 'number' && Number.isFinite(options.targetDiscountPercent)) {
    baseDiscount = options.targetDiscountPercent;
  } else {
    if (options.hasDiscoveryBooks) baseDiscount += 4;
    if (options.isTopTier) baseDiscount -= 2;
  }

  const clampedTarget = Math.min(45, Math.max(12, baseDiscount));
  const rawPrice = total * (1 - clampedTarget / 100);

  // Floor: protect unit economics (at least KES 45/book or KES 50 total)
  // Ceiling: guarantee at least KES 15 savings over buying individually
  const minFloor = Math.min(total - 5, Math.max(50, count * 45));
  const maxCeiling = Math.max(minFloor, total - 15);

  const bundlePrice = roundToFive(rawPrice, minFloor, maxCeiling);
  const savings = Math.max(0, total - bundlePrice);
  const effectiveDiscount = total > 0 ? Math.round((savings / total) * 100) : clampedTarget;

  return {
    bundlePrice,
    discountPercent: Math.min(70, Math.max(5, effectiveDiscount)),
    savings,
  };
}

/**
 * Clean KES-5 price recomputation used when catalog book prices shift.
 */
export function computeSyncedBundlePrice(
  totalIndividualPrice: number,
  configuredDiscountPercent: number,
  bookCount: number
): number {
  const disc = Math.min(70, Math.max(5, Number(configuredDiscountPercent) || 25));
  return computeSmartBundlePrice(totalIndividualPrice, bookCount, {
    targetDiscountPercent: disc,
  }).bundlePrice;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const id of a) {
    if (b.has(id)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function normalizeText(val?: string | null): string {
  return String(val || '').trim().toLowerCase();
}

interface ScoredBook {
  id: string;
  title: string;
  author: string;
  authorKey: string;
  category: string;
  categoryKey: string;
  price: number;
  rating: number;
  sales: number;
  clicks: number;
  conversionRate: number;
  demandScore: number;
  discoveryScore: number;
  bestseller: boolean;
  featured: boolean;
}

/**
 * Build co-purchase affinity graph from:
 * 1. Books bought together in the same completed order (weight 2.0)
 * 2. Books bought by the same user across separate completed orders (weight 1.0)
 */
async function buildCoPurchaseGraph(publishedIds: Set<string>): Promise<Map<string, Map<string, number>>> {
  const graph = new Map<string, Map<string, number>>();

  const addEdge = (a: string, b: string, weight: number) => {
    if (a === b || !publishedIds.has(a) || !publishedIds.has(b)) return;
    if (!graph.has(a)) graph.set(a, new Map());
    if (!graph.has(b)) graph.set(b, new Map());
    graph.get(a)!.set(b, (graph.get(a)!.get(b) || 0) + weight);
    graph.get(b)!.set(a, (graph.get(b)!.get(a) || 0) + weight);
  };

  try {
    const completedOrders = await prisma.orders.findMany({
      where: { status: 'completed' },
      select: {
        user_id: true,
        items: { select: { book_id: true } },
      },
      orderBy: { created_at: 'desc' },
      take: 1000,
    });

    const userHistory = new Map<string, Set<string>>();

    for (const order of completedOrders) {
      const ids = Array.from(
        new Set(
          (order.items || [])
            .map((it) => it.book_id)
            .filter((id): id is string => Boolean(id && publishedIds.has(id)))
        )
      );

      // Same-order co-purchases (strongest signal)
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          addEdge(ids[i], ids[j], 2);
        }
      }

      if (order.user_id) {
        if (!userHistory.has(order.user_id)) {
          userHistory.set(order.user_id, new Set());
        }
        const set = userHistory.get(order.user_id)!;
        for (const id of ids) set.add(id);
      }
    }

    // Same-reader cross-order affinity (capped per user to prevent power-buyer dominance)
    for (const bookSet of userHistory.values()) {
      const arr = Array.from(bookSet).slice(0, 12);
      if (arr.length < 2) continue;
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length; j++) {
          addEdge(arr[i], arr[j], 1);
        }
      }
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[BundleEngine] Co-purchase graph notice:', msg);
  }

  return graph;
}

/**
 * Generate smart, non-overlapping bundle candidates from live catalog & customer behavior.
 */
export async function generateSmartBundleCandidates(): Promise<{
  candidates: SmartBundleCandidate[];
  existingTitles: Set<string>;
  existingBookSets: Set<string>[];
}> {
  const signals = await collectBehaviorSignals();

  // Only consider published books with a valid positive price
  const publishedBooks: ScoredBook[] = signals.books
    .filter((b) => b.is_published !== false && Number(b.price) > 0)
    .map((b) => {
      const sales = signals.salesByBook.get(b.id)?.units || 0;
      const clicks = Math.max(Number(b.clicks_count) || 0, signals.clickEventsByBook.get(b.id) || 0);
      const reviewInfo = signals.reviewsByBook.get(b.id);
      const rating = reviewInfo?.avgRating || Number(b.rating) || 4.5;
      const conversionRate = clicks > 0 ? sales / clicks : 0;

      // Log-dampened demand score so one outlier doesn't crush the rest of the catalog
      const demandScore =
        Math.log1p(sales) * 14 +
        Math.log1p(clicks) * 4 +
        rating * 2 +
        (b.bestseller ? 6 : 0) +
        (b.featured ? 3 : 0);

      // Discovery score: high-curiosity / high-rated books that haven't converted yet
      const discoveryScore =
        Math.log1p(clicks) * 7 +
        rating * 3 +
        (sales === 0 ? 6 : sales === 1 ? 3 : 0) -
        Math.log1p(sales) * 2;

      const category = (b.categories?.name || 'General').trim() || 'General';
      const author = String(b.author || '').trim();

      return {
        id: b.id,
        title: b.title,
        author,
        authorKey: normalizeText(author),
        category,
        categoryKey: normalizeText(category),
        price: Number(b.price) || 0,
        rating,
        sales,
        clicks,
        conversionRate,
        demandScore,
        discoveryScore,
        bestseller: Boolean(b.bestseller),
        featured: Boolean(b.featured),
      };
    });

  const bookById = new Map<string, ScoredBook>(publishedBooks.map((b) => [b.id, b]));
  const publishedIds = new Set<string>(publishedBooks.map((b) => b.id));

  // Load existing bundles (titles + book ID sets) for deduplication
  const existingBundles = await prisma.bundles.findMany({
    select: {
      id: true,
      title: true,
      bundle_books: { select: { book_id: true } },
    },
  });

  const existingTitles = new Set<string>(
    existingBundles.map((b) => normalizeText(b.title))
  );
  const existingBookSets: Set<string>[] = existingBundles.map(
    (b) => new Set((b.bundle_books || []).map((bb) => bb.book_id))
  );

  if (publishedBooks.length < MIN_BUNDLE_BOOKS) {
    return { candidates: [], existingTitles, existingBookSets };
  }

  const proposals: SmartBundleCandidate[] = [];

  // ── Strategy 1: Frequently Bought Together (Co-Purchase Affinity) ──────────
  const coGraph = await buildCoPurchaseGraph(publishedIds);
  const seenPairs = new Set<string>();
  const coTriples: Array<{ books: ScoredBook[]; weight: number }> = [];

  for (const [idA, neighbors] of coGraph.entries()) {
    for (const [idB, weight] of neighbors.entries()) {
      if (weight < 2) continue;
      const pairKey = idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const bookA = bookById.get(idA);
      const bookB = bookById.get(idB);
      if (!bookA || !bookB) continue;

      const selected: ScoredBook[] = [bookA, bookB];

      // Try to extend pair to a cohesive 3-book pack using a shared neighbor or same-category top pick
      let bestThird: ScoredBook | null = null;
      let bestThirdScore = 0;

      for (const candidate of publishedBooks) {
        if (candidate.id === idA || candidate.id === idB) continue;
        const wA = coGraph.get(idA)?.get(candidate.id) || 0;
        const wB = coGraph.get(idB)?.get(candidate.id) || 0;
        const sameCatBonus =
          candidate.categoryKey === bookA.categoryKey || candidate.categoryKey === bookB.categoryKey
            ? 4
            : 0;
        const combined = (wA + wB) * 5 + sameCatBonus + candidate.demandScore * 0.25;
        if (combined > bestThirdScore) {
          bestThirdScore = combined;
          bestThird = candidate;
        }
      }

      if (bestThird && bestThirdScore >= 6) {
        selected.push(bestThird);
      }

      coTriples.push({ books: selected, weight: weight * 10 + bestThirdScore });
    }
  }

  coTriples.sort((a, b) => b.weight - a.weight);
  for (const entry of coTriples.slice(0, 2)) {
    const books = entry.books;
    const total = books.reduce((s, b) => s + b.price, 0);
    const categories = Array.from(new Set(books.map((b) => b.category)));
    const primaryCat = categories.length === 1 ? categories[0] : 'Reader Favorites';
    const pricing = computeSmartBundlePrice(total, books.length, {
      isTopTier: true,
      hasDiscoveryBooks: books.some((b) => b.sales === 0),
    });

    proposals.push({
      strategy: 'co_purchase',
      title:
        categories.length === 1
          ? `${primaryCat} Readers' Choice Pack (${books.length} eBooks)`
          : `Frequently Bought Together Pack (${books.length} eBooks)`,
      description: `Readers who bought "${books[0].title}" also love "${books[1].title}". Save ${pricing.discountPercent}% (KES ${pricing.savings}) and unlock all ${books.length} eBooks together.`,
      category: primaryCat,
      bookIds: books.map((b) => b.id),
      totalIndividualPrice: total,
      bundlePrice: pricing.bundlePrice,
      discountPercent: pricing.discountPercent,
      featured: true,
      score: 100 + entry.weight,
    });
  }

  // ── Strategy 2: Anchor + Discovery Category Packs (Author-Diverse) ─────────
  const booksByCategory = new Map<string, ScoredBook[]>();
  for (const b of publishedBooks) {
    if (!booksByCategory.has(b.categoryKey)) {
      booksByCategory.set(b.categoryKey, []);
    }
    booksByCategory.get(b.categoryKey)!.push(b);
  }

  const rankedCategories = Array.from(booksByCategory.entries())
    .filter(([, list]) => list.length >= MIN_BUNDLE_BOOKS)
    .map(([key, list]) => {
      const catStat = signals.categoryBehavior.get(key);
      const soldUnits = catStat?.soldUnits || 0;
      const clicks = catStat?.clicks || 0;
      const catScore = soldUnits * 12 + clicks * 1.5 + Math.min(list.length, 10) * 2;
      return {
        key,
        displayName: list[0].category,
        books: list,
        tier: catStat?.performanceTier || 'emerging',
        catScore,
      };
    })
    .sort((a, b) => b.catScore - a.catScore)
    .slice(0, 4);

  for (const cat of rankedCategories) {
    // 1. Anchor book: highest proven demand in category
    const byDemand = [...cat.books].sort((a, b) => b.demandScore - a.demandScore);
    const anchor = byDemand[0];

    // 2. Companion / discovery books: prefer distinct authors + high discovery/demand blend
    const remaining = byDemand.slice(1);
    const picked: ScoredBook[] = [anchor];
    const usedAuthors = new Set<string>(anchor.authorKey ? [anchor.authorKey] : []);

    const targetSize = cat.books.length >= 3 ? 3 : 2;

    // First pass: pick best companions from distinct authors
    const rankedCompanions = [...remaining].sort((a, b) => {
      const scoreA = a.discoveryScore * 0.6 + a.demandScore * 0.4;
      const scoreB = b.discoveryScore * 0.6 + b.demandScore * 0.4;
      return scoreB - scoreA;
    });

    for (const candidate of rankedCompanions) {
      if (picked.length >= targetSize) break;
      if (candidate.authorKey && usedAuthors.has(candidate.authorKey)) continue;
      picked.push(candidate);
      if (candidate.authorKey) usedAuthors.add(candidate.authorKey);
    }

    // Second pass (if category has few authors): fill remaining slots with best remaining
    for (const candidate of rankedCompanions) {
      if (picked.length >= targetSize) break;
      if (picked.some((p) => p.id === candidate.id)) continue;
      picked.push(candidate);
    }

    if (picked.length < MIN_BUNDLE_BOOKS) continue;

    const total = picked.reduce((s, b) => s + b.price, 0);
    const hasDiscovery = picked.some((b) => b.sales === 0);
    const pricing = computeSmartBundlePrice(total, picked.length, {
      isTopTier: cat.tier === 'top',
      hasDiscoveryBooks: hasDiscovery,
    });

    proposals.push({
      strategy: 'category_anchor_discovery',
      title: `${cat.displayName} Essentials Pack (${picked.length} eBooks)`,
      description: `Includes "${anchor.title}" plus ${picked.length - 1} top-rated ${cat.displayName} companion${picked.length > 2 ? 's' : ''}. Save ${pricing.discountPercent}% (KES ${pricing.savings}) with instant unlock.`,
      category: cat.displayName,
      bookIds: picked.map((b) => b.id),
      totalIndividualPrice: total,
      bundlePrice: pricing.bundlePrice,
      discountPercent: pricing.discountPercent,
      featured: cat.tier === 'top',
      score: 70 + cat.catScore * 0.5,
    });
  }

  // ── Strategy 3: Author Spotlight Collections ───────────────────────────────
  const booksByAuthor = new Map<string, ScoredBook[]>();
  for (const b of publishedBooks) {
    if (!b.authorKey || b.authorKey === 'unknown' || b.authorKey === 'various') continue;
    if (!booksByAuthor.has(b.authorKey)) {
      booksByAuthor.set(b.authorKey, []);
    }
    booksByAuthor.get(b.authorKey)!.push(b);
  }

  const rankedAuthors = Array.from(booksByAuthor.values())
    .filter((list) => list.length >= MIN_BUNDLE_BOOKS)
    .map((list) => {
      const sorted = [...list].sort((a, b) => b.demandScore - a.demandScore);
      const totalDemand = sorted.slice(0, 3).reduce((s, b) => s + b.demandScore, 0);
      return { authorName: sorted[0].author, books: sorted.slice(0, 3), score: totalDemand };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  for (const authorGroup of rankedAuthors) {
    const books = authorGroup.books;
    const total = books.reduce((s, b) => s + b.price, 0);
    const pricing = computeSmartBundlePrice(total, books.length, {
      hasDiscoveryBooks: books.some((b) => b.sales === 0),
    });

    proposals.push({
      strategy: 'author_collection',
      title: `${authorGroup.authorName} Collection (${books.length} eBooks)`,
      description: `Complete ${books.length}-book digital collection by ${authorGroup.authorName}. Save ${pricing.discountPercent}% (KES ${pricing.savings}) over buying individually.`,
      category: books[0].category,
      bookIds: books.map((b) => b.id),
      totalIndividualPrice: total,
      bundlePrice: pricing.bundlePrice,
      discountPercent: pricing.discountPercent,
      featured: false,
      score: 55 + authorGroup.score * 0.4,
    });
  }

  // ── Strategy 4: Cross-Category Bestsellers Starter Pack ────────────────────
  const byGlobalDemand = [...publishedBooks].sort((a, b) => b.demandScore - a.demandScore);
  const crossPicked: ScoredBook[] = [];
  const usedCats = new Set<string>();
  const usedCrossAuthors = new Set<string>();

  for (const b of byGlobalDemand) {
    if (crossPicked.length >= 3) break;
    if (usedCats.has(b.categoryKey)) continue;
    if (b.authorKey && usedCrossAuthors.has(b.authorKey)) continue;
    crossPicked.push(b);
    usedCats.add(b.categoryKey);
    if (b.authorKey) usedCrossAuthors.add(b.authorKey);
  }

  if (crossPicked.length >= MIN_BUNDLE_BOOKS) {
    const total = crossPicked.reduce((s, b) => s + b.price, 0);
    const pricing = computeSmartBundlePrice(total, crossPicked.length, { isTopTier: true });
    proposals.push({
      strategy: 'cross_category_flagship',
      title: `Midusa Bestsellers Starter Pack (${crossPicked.length} eBooks)`,
      description: `Our top-performing eBooks across ${crossPicked.map((b) => b.category).join(', ')}. Save ${pricing.discountPercent}% (KES ${pricing.savings}) in one instant checkout.`,
      category: 'Value Pack',
      bookIds: crossPicked.map((b) => b.id),
      totalIndividualPrice: total,
      bundlePrice: pricing.bundlePrice,
      discountPercent: pricing.discountPercent,
      featured: true,
      score: 85,
    });
  }

  // ── Deduplicate by Title & Jaccard Book-Set Overlap ────────────────────────
  proposals.sort((a, b) => b.score - a.score);

  const accepted: SmartBundleCandidate[] = [];
  const acceptedSets: Set<string>[] = [...existingBookSets];
  const acceptedTitles = new Set<string>(existingTitles);

  for (const candidate of proposals) {
    if (accepted.length >= MAX_NEW_BUNDLES_PER_RUN) break;

    const titleKey = normalizeText(candidate.title);
    if (acceptedTitles.has(titleKey)) continue;

    const candidateSet = new Set(candidate.bookIds);
    const tooSimilar = acceptedSets.some(
      (existingSet) => jaccardSimilarity(candidateSet, existingSet) >= MAX_JACCARD_OVERLAP
    );
    if (tooSimilar) continue;

    accepted.push(candidate);
    acceptedSets.push(candidateSet);
    acceptedTitles.add(titleKey);
  }

  // Mark only the top 2 newly created bundles as featured so the storefront stays curated
  accepted.forEach((c, idx) => {
    c.featured = idx < 2;
  });

  return { candidates: accepted, existingTitles, existingBookSets };
}

export default {
  computeSmartBundlePrice,
  computeSyncedBundlePrice,
  generateSmartBundleCandidates,
};
