const { prisma } = require('../config/database');
const { getCache, setCache, delCachePattern } = require('../config/redis');
const { slugify, generateUniqueCategorySlug } = require('../utils/seo');
const { resolveDisplayOriginalPrice } = require('../services/pricingEngine');

function formatCategory(cat) {
  if (!cat) return cat;
  return {
    ...cat,
    slug: cat.slug || slugify(cat.name, 60),
    description: cat.description || '',
    seoTitle: cat.seo_title || '',
    seoDescription: cat.seo_description || '',
  };
}

// Get all categories
const getCategories = async (req, res) => {
  try {
    const cacheKey = 'categories:all';
    const cached = await getCache(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=1800');
      return res.status(200).json(cached);
    }
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=1800');

    let categories = await prisma.categories.findMany({
      include: {
        _count: {
          select: {
            books: { where: { is_published: true } }
          }
        }
      },
      orderBy: {
        name: 'asc'
      }
    });

    if (!categories || categories.length === 0) {
      categories = [
        { id: 'c1', name: 'Self Development', _count: { books: 0 } },
        { id: 'c2', name: 'Psychology', _count: { books: 0 } },
        { id: 'c3', name: 'Finance & Business', _count: { books: 0 } },
        { id: 'c4', name: 'Christianity', _count: { books: 0 } },
        { id: 'c5', name: 'Programming', _count: { books: 0 } },
        { id: 'c6', name: 'Marketing', _count: { books: 0 } },
      ];
    }

    const formatted = categories.map(formatCategory);

    // Cache categories for 30 minutes (1800s)
    await setCache(cacheKey, formatted, 1800);

    res.status(200).json(formatted);
  } catch (error) {
    console.error('Error fetching categories:', error);
    res.status(200).json([
      { id: 'c1', name: 'Self Development', slug: 'self-development', _count: { books: 0 } },
      { id: 'c2', name: 'Psychology', slug: 'psychology', _count: { books: 0 } },
      { id: 'c3', name: 'Finance & Business', slug: 'finance-business', _count: { books: 0 } },
      { id: 'c4', name: 'Christianity', slug: 'christianity', _count: { books: 0 } },
      { id: 'c5', name: 'Programming', slug: 'programming', _count: { books: 0 } },
      { id: 'c6', name: 'Marketing', slug: 'marketing', _count: { books: 0 } },
    ]);
  }
};

// Get category by slug along with published books in that category
const getCategoryBySlug = async (req, res) => {
  try {
    const rawSlug = decodeURIComponent(req.params.slug || '').trim().toLowerCase();
    if (!rawSlug) {
      return res.status(400).json({ error: 'Category slug is required' });
    }

    const cacheKey = `categories:slug:${rawSlug}`;
    const cached = await getCache(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=1800');
      return res.status(200).json(cached);
    }

    const allCats = await prisma.categories.findMany();
    const category = allCats.find(
      (c) => (c.slug && c.slug.toLowerCase() === rawSlug) || slugify(c.name, 60) === rawSlug
    );

    if (!category) {
      return res.status(404).json({ error: 'Category not found' });
    }

    const books = await prisma.books.findMany({
      where: { category_id: category.id, is_published: true },
      include: { categories: true },
      orderBy: [{ bestseller: 'desc' }, { created_at: 'desc' }],
    });

    const formattedBooks = books.map((b) => {
      const currentPrice = b.price || 0;
      const discountPercent = Number(b.discount) || 0;
      const originalPrice = resolveDisplayOriginalPrice(currentPrice, discountPercent);
      const bookSlug = b.slug || b.id;
      return {
        id: b.id,
        slug: bookSlug,
        bookUrl: `https://midusaelibrary.co.ke/books/${bookSlug}`,
        title: b.title,
        author: b.author,
        description: b.description || '',
        category: category.name,
        categorySlug: category.slug || slugify(category.name, 60),
        coverImage: b.cover_url || '',
        price: currentPrice,
        originalPrice,
        discountPercent,
        discount: discountPercent,
        rating: b.rating ? parseFloat(b.rating) : 0,
        featured: Boolean(b.featured),
        bestseller: Boolean(b.bestseller),
      };
    });

    const payload = {
      category: formatCategory(category),
      books: formattedBooks,
    };

    await setCache(cacheKey, payload, 300);
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=1800');
    res.status(200).json(payload);
  } catch (error) {
    console.error('Error fetching category by slug:', error);
    res.status(500).json({ error: 'Failed to fetch category' });
  }
};

// Get single category
const getCategoryById = async (req, res) => {
  try {
    const { id } = req.params;
    const cacheKey = `categories:id:${id}`;
    const cached = await getCache(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=1800');
      return res.status(200).json(cached);
    }
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=1800');

    const category = await prisma.categories.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            books: true
          }
        }
      }
    });

    if (!category) {
      return res.status(404).json({
        error: 'Category not found'
      });
    }

    await setCache(cacheKey, category, 1800);

    res.status(200).json(category);
  } catch (error) {
    console.error('Error fetching category:', error);
    res.status(500).json({
      error: 'Failed to fetch category'
    });
  }
};

// Create category
const createCategory = async (req, res) => {
  try {
    const { name, image_url, description = '', slug, seoTitle = '', seoDescription = '' } = req.body;

    if (!name || name.trim() === '') {
      return res.status(400).json({
        error: 'Category name is required'
      });
    }

    const existingCategory = await prisma.categories.findUnique({
      where: {
        name: name.trim()
      }
    });

    if (existingCategory) {
      return res.status(409).json({
        error: 'Category already exists'
      });
    }

    const finalSlug = await generateUniqueCategorySlug(prisma, slug || name.trim());
    const finalDesc = String(description || '').trim() ||
      `Explore top ${name.trim()} eBooks at MidusaElibrary. Instant digital download in Kenya with automated M-PESA checkout.`;

    const category = await prisma.categories.create({
      data: {
        name: name.trim(),
        slug: finalSlug,
        description: finalDesc,
        seo_title: String(seoTitle || '').trim(),
        seo_description: String(seoDescription || '').trim(),
        ...(image_url ? { image_url } : {})
      }
    });

    await delCachePattern('categories:*');
    await delCachePattern('books:*');

    res.status(201).json(formatCategory(category));
  } catch (error) {
    console.error('Error creating category:', error);
    res.status(500).json({
      error: 'Failed to create category'
    });
  }
};

// Update category
const updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, image_url, description, slug, seoTitle, seoDescription } = req.body;

    if (!name || name.trim() === '') {
      return res.status(400).json({
        error: 'Category name is required'
      });
    }

    const existingCategory = await prisma.categories.findFirst({
      where: {
        name: name.trim(),
        NOT: {
          id
        }
      }
    });

    if (existingCategory) {
      return res.status(409).json({
        error: 'Category name already exists'
      });
    }

    const data = {
      name: name.trim(),
      image_url: image_url ?? undefined
    };
    if (slug !== undefined && String(slug).trim()) {
      data.slug = await generateUniqueCategorySlug(prisma, String(slug).trim(), id);
    }
    if (description !== undefined) data.description = String(description).trim();
    if (seoTitle !== undefined) data.seo_title = String(seoTitle).trim();
    if (seoDescription !== undefined) data.seo_description = String(seoDescription).trim();

    const category = await prisma.categories.update({
      where: { id },
      data
    });

    await delCachePattern('categories:*');
    await delCachePattern('books:*');

    res.status(200).json(formatCategory(category));
  } catch (error) {
    console.error('Error updating category:', error);

    if (error.code === 'P2025') {
      return res.status(404).json({
        error: 'Category not found'
      });
    }

    res.status(500).json({
      error: 'Failed to update category'
    });
  }
};

// Delete category
const deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;

    const bookCount = await prisma.books.count({
      where: {
        category_id: id
      }
    });

    if (bookCount > 0) {
      return res.status(400).json({
        error: 'Cannot delete category because it contains books'
      });
    }

    await prisma.categories.delete({
      where: { id }
    });

    await delCachePattern('categories:*');
    await delCachePattern('books:*');

    res.status(200).json({
      message: 'Category deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting category:', error);

    if (error.code === 'P2025') {
      return res.status(404).json({
        error: 'Category not found'
      });
    }

    res.status(500).json({
      error: 'Failed to delete category'
    });
  }
};

module.exports = {
  getCategories,
  getCategoryById,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  deleteCategory
};
