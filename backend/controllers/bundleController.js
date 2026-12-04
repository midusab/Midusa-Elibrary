/**
 * Bundle Pack Controller
 *
 * Manages curated & behavior-generated eBook Bundle Packs.
 * Bundles combine 2+ books at a bundle discount and resolve proportionally
 * into individual order_items at checkout so every included book unlocks
 * automatically in the customer's Library upon M-Pesa confirmation.
 */
const { prisma } = require('../config/database');
const { delCachePattern, getCache, setCache } = require('../config/redis');
const { collectBehaviorSignals } = require('../services/pricingEngine');

const isUuid = (str) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));

function formatBundle(bundle) {
  const books = (bundle.bundle_books || [])
    .map((bb) => bb.books)
    .filter((b) => Boolean(b) && b.is_published !== false)
    .map((b) => ({
      id: b.id,
      slug: b.slug || b.id,
      title: b.title,
      author: b.author,
      category: b.categories?.name || '',
      coverImage: b.cover_url || '',
      price: Number(b.price) || 0,
      rating: b.rating ? parseFloat(b.rating) : 4.8,
    }));

  const bookIds = books.map((b) => b.id);
  const totalIndividualPrice = books.reduce((sum, b) => sum + (b.price || 0), 0);
  const bundlePrice = Math.max(1, Number(bundle.bundle_price) || 0);
  const savings = Math.max(0, totalIndividualPrice - bundlePrice);
  const effectiveDiscount = totalIndividualPrice > 0
    ? Math.round((savings / totalIndividualPrice) * 100)
    : (Number(bundle.discount_percent) || 0);

  return {
    id: bundle.id,
    title: bundle.title,
    description: bundle.description || '',
    category: bundle.category || (books[0]?.category || 'Curated Pack'),
    bundlePrice,
    price: bundlePrice,
    totalIndividualPrice,
    originalPrice: totalIndividualPrice,
    savings,
    discountPercent: effectiveDiscount || Number(bundle.discount_percent) || 25,
    isActive: Boolean(bundle.is_active),
    featured: Boolean(bundle.featured),
    isBundle: true,
    bookIds,
    books,
    createdAt: bundle.created_at,
    updatedAt: bundle.updated_at,
  };
}

const bundleInclude = {
  bundle_books: {
    include: {
      books: {
        include: {
          categories: true,
        },
      },
    },
  },
};

// PUBLIC: GET /api/bundles
const getPublicBundles = async (req, res) => {
  try {
    const cacheKey = 'bundles:public';
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const bundles = await prisma.bundles.findMany({
      where: { is_active: true },
      include: bundleInclude,
      orderBy: [{ featured: 'desc' }, { created_at: 'desc' }],
    });

    const formatted = bundles
      .map(formatBundle)
      .filter((b) => b.books.length >= 2);

    await setCache(cacheKey, formatted, 120);
    res.json(formatted);
  } catch (error) {
    console.error('getPublicBundles error:', error);
    res.status(500).json({ error: 'Failed to fetch bundle packs' });
  }
};

// ADMIN: GET /api/bundles/admin
const getAllBundles = async (req, res) => {
  try {
    const bundles = await prisma.bundles.findMany({
      include: bundleInclude,
      orderBy: [{ created_at: 'desc' }],
    });

    res.json(bundles.map(formatBundle));
  } catch (error) {
    console.error('getAllBundles error:', error);
    res.status(500).json({ error: 'Failed to fetch bundles' });
  }
};

// ADMIN: POST /api/bundles/admin (create or update)
const saveBundle = async (req, res) => {
  try {
    const {
      id,
      title,
      description = '',
      category = '',
      discountPercent = 25,
      bundlePrice,
      autoPrice = true,
      isActive = true,
      featured = false,
      bookIds = [],
    } = req.body || {};

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Bundle title is required' });
    }

    const validBookIds = Array.from(new Set((Array.isArray(bookIds) ? bookIds : []).filter(isUuid)));
    if (validBookIds.length < 2) {
      return res.status(400).json({ error: 'Select at least 2 books to create a bundle pack' });
    }

    const selectedBooks = await prisma.books.findMany({
      where: { id: { in: validBookIds } },
      include: { categories: true },
    });

    if (selectedBooks.length < 2) {
      return res.status(400).json({ error: 'At least 2 valid books are required for a bundle pack' });
    }

    const totalIndividual = selectedBooks.reduce((sum, b) => sum + (Number(b.price) || 0), 0);
    const normalizedDiscount = Math.min(70, Math.max(5, parseInt(discountPercent, 10) || 25));

    const shouldAutoPrice = Boolean(autoPrice) || bundlePrice === undefined || bundlePrice === null || bundlePrice === '';
    const finalBundlePrice = shouldAutoPrice
      ? Math.max(30, Math.round(totalIndividual * (1 - normalizedDiscount / 100)))
      : Math.max(10, Math.round(Number(bundlePrice) || totalIndividual));

    const derivedCategory = String(category || '').trim() || selectedBooks[0]?.categories?.name || 'Curated Pack';

    let bundle;
    if (id && isUuid(id)) {
      bundle = await prisma.bundles.update({
        where: { id },
        data: {
          title: String(title).trim(),
          description: String(description || '').trim(),
          category: derivedCategory,
          bundle_price: finalBundlePrice,
          discount_percent: normalizedDiscount,
          is_active: Boolean(isActive),
          featured: Boolean(featured),
          updated_at: new Date(),
        },
      });
      await prisma.bundle_books.deleteMany({ where: { bundle_id: id } });
    } else {
      bundle = await prisma.bundles.create({
        data: {
          title: String(title).trim(),
          description: String(description || '').trim(),
          category: derivedCategory,
          bundle_price: finalBundlePrice,
          discount_percent: normalizedDiscount,
          is_active: Boolean(isActive),
          featured: Boolean(featured),
        },
      });
    }

    await prisma.bundle_books.createMany({
      data: selectedBooks.map((b) => ({
        bundle_id: bundle.id,
        book_id: b.id,
      })),
      skipDuplicates: true,
    });

    const finalRecord = await prisma.bundles.findUnique({
      where: { id: bundle.id },
      include: bundleInclude,
    });

    await delCachePattern('bundles:*');
    res.status(id ? 200 : 201).json({
      success: true,
      bundle: formatBundle(finalRecord),
    });
  } catch (error) {
    console.error('saveBundle error:', error);
    res.status(500).json({ error: 'Failed to save bundle pack' });
  }
};

// ADMIN: PATCH /api/bundles/admin/:id/toggle
const toggleBundle = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isUuid(id)) {
      return res.status(400).json({ error: 'Valid bundle ID is required' });
    }

    const existing = await prisma.bundles.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Bundle not found' });
    }

    const updated = await prisma.bundles.update({
      where: { id },
      data: {
        is_active: !existing.is_active,
        updated_at: new Date(),
      },
      include: bundleInclude,
    });

    await delCachePattern('bundles:*');
    res.json({ success: true, bundle: formatBundle(updated) });
  } catch (error) {
    console.error('toggleBundle error:', error);
    res.status(500).json({ error: 'Failed to toggle bundle status' });
  }
};

// ADMIN: DELETE /api/bundles/admin/:id
const deleteBundle = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isUuid(id)) {
      return res.status(400).json({ error: 'Valid bundle ID is required' });
    }

    await prisma.bundles.delete({ where: { id } });
    await delCachePattern('bundles:*');
    res.json({ success: true, message: 'Bundle pack deleted' });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Bundle not found' });
    }
    console.error('deleteBundle error:', error);
    res.status(500).json({ error: 'Failed to delete bundle pack' });
  }
};

/**
 * Core generator: creates smart 3-book bundles from top-performing categories
 * using customer purchasing & click behavior.
 */
async function generateSmartBundlesFromBehavior() {
  const signals = await collectBehaviorSignals();

  // Rank categories by completed sales, then clicks
  const rankedCategories = Array.from(signals.categoryBehavior.entries())
    .map(([key, stat]) => ({ key, ...stat }))
    .sort((a, b) => (b.soldUnits - a.soldUnits) || (b.clicks - a.clicks))
    .slice(0, 3);

  const existingBundles = await prisma.bundles.findMany({
    select: { id: true, title: true },
  });
  const existingTitles = new Set(existingBundles.map((b) => b.title.toLowerCase().trim()));

  const createdBundles = [];

  for (const cat of rankedCategories) {
    const catBooks = signals.books
      .filter((b) => (b.categories?.name || 'General').trim().toLowerCase() === cat.key)
      .map((b) => {
        const sales = signals.salesByBook.get(b.id)?.units || 0;
        const clicks = Math.max(b.clicks_count || 0, signals.clickEventsByBook.get(b.id) || 0);
        const rating = Number(b.rating) || 4.5;
        const score = sales * 10 + clicks * 2 + (b.bestseller ? 5 : 0) + (b.featured ? 3 : 0) + rating;
        return { book: b, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((entry) => entry.book);

    if (catBooks.length < 2) continue;

    const displayCat = catBooks[0].categories?.name || 'Curated';
    const bundleTitle = `${displayCat} Essentials Pack (${catBooks.length} eBooks)`;
    if (existingTitles.has(bundleTitle.toLowerCase())) continue;

    const totalIndividual = catBooks.reduce((s, b) => s + (Number(b.price) || 0), 0);
    const discountPercent = cat.performanceTier === 'top' ? 25 : 30;
    const bundlePrice = Math.max(30, Math.round(totalIndividual * (1 - discountPercent / 100)));

    const created = await prisma.bundles.create({
      data: {
        title: bundleTitle,
        description: `Save ${discountPercent}% with our top ${catBooks.length} reader favorites in ${displayCat}. Instant M-Pesa unlock for all titles.`,
        category: displayCat,
        bundle_price: bundlePrice,
        discount_percent: discountPercent,
        is_active: true,
        featured: cat.performanceTier === 'top',
      },
    });

    await prisma.bundle_books.createMany({
      data: catBooks.map((b) => ({
        bundle_id: created.id,
        book_id: b.id,
      })),
      skipDuplicates: true,
    });

    const full = await prisma.bundles.findUnique({
      where: { id: created.id },
      include: bundleInclude,
    });
    createdBundles.push(formatBundle(full));
  }

  await delCachePattern('bundles:*');
  return createdBundles;
}

// ADMIN: POST /api/bundles/admin/auto-generate
const autoGenerateBundles = async (req, res) => {
  try {
    const created = await generateSmartBundlesFromBehavior();
    res.json({
      success: true,
      createdCount: created.length,
      message: created.length > 0
        ? `Created ${created.length} smart bundle pack(s) from top-performing categories.`
        : 'Smart category bundles already exist for the top categories.',
      bundles: created,
    });
  } catch (error) {
    console.error('autoGenerateBundles error:', error);
    res.status(500).json({ error: 'Failed to generate smart bundles' });
  }
};

module.exports = {
  getPublicBundles,
  getAllBundles,
  saveBundle,
  toggleBundle,
  deleteBundle,
  autoGenerateBundles,
  generateSmartBundlesFromBehavior,
};
