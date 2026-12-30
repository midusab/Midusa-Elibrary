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
const {
  computeSmartBundlePrice,
  generateSmartBundleCandidates,
} = require('../services/bundleEngine');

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
    category: bundle.category || (books[0]?.category || 'Value Pack'),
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
    const smartPricing = computeSmartBundlePrice(totalIndividual, selectedBooks.length, {
      targetDiscountPercent: normalizedDiscount,
    });
    const finalBundlePrice = shouldAutoPrice
      ? smartPricing.bundlePrice
      : Math.max(10, Math.round(Number(bundlePrice) || totalIndividual));
    const effectiveDiscountPercent = shouldAutoPrice
      ? smartPricing.discountPercent
      : (totalIndividual > 0
          ? Math.min(70, Math.max(5, Math.round(((totalIndividual - finalBundlePrice) / totalIndividual) * 100)))
          : normalizedDiscount);

    const derivedCategory = String(category || '').trim() || selectedBooks[0]?.categories?.name || 'Value Pack';

    let bundle;
    if (id && isUuid(id)) {
      bundle = await prisma.bundles.update({
        where: { id },
        data: {
          title: String(title).trim(),
          description: String(description || '').trim(),
          category: derivedCategory,
          bundle_price: finalBundlePrice,
          discount_percent: effectiveDiscountPercent,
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
          discount_percent: effectiveDiscountPercent,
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
 * Core generator: creates diverse, non-overlapping smart bundles using:
 *  - Co-purchase affinity ("Frequently Bought Together")
 *  - Anchor + Discovery category packs (author-diverse)
 *  - Author spotlight collections
 *  - Cross-category flagship starter pack
 */
async function generateSmartBundlesFromBehavior() {
  const { candidates } = await generateSmartBundleCandidates();
  const createdBundles = [];

  for (const candidate of candidates) {
    const created = await prisma.bundles.create({
      data: {
        title: candidate.title,
        description: candidate.description,
        category: candidate.category,
        bundle_price: candidate.bundlePrice,
        discount_percent: candidate.discountPercent,
        is_active: true,
        featured: candidate.featured,
      },
    });

    await prisma.bundle_books.createMany({
      data: candidate.bookIds.map((bookId) => ({
        bundle_id: created.id,
        book_id: bookId,
      })),
      skipDuplicates: true,
    });

    const full = await prisma.bundles.findUnique({
      where: { id: created.id },
      include: bundleInclude,
    });

    if (full) {
      createdBundles.push({
        ...formatBundle(full),
        strategy: candidate.strategy,
      });
    }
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
        ? `Created ${created.length} smart bundle pack(s) using co-purchase, anchor+discovery, author, and bestseller strategies.`
        : 'All recommended smart bundles already exist with no overlapping duplicates to add.',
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
