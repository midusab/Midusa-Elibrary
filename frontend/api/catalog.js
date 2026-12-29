import process from 'node:process';

const API_ORIGIN = (
  process.env.SEO_API_ORIGIN ||
  process.env.VITE_API_ORIGIN ||
  'https://midusa-elibrary-api.onrender.com'
).replace(/\/+$/, '');

function slimBook(book) {
  if (!book || typeof book !== 'object') return null;
  const price = Number(book.price);
  if (!Number.isFinite(price) || price <= 0) return null;
  const rawDesc = String(book.description || '').replace(/\s+/g, ' ').trim();
  const shortDesc = rawDesc.length > 220 ? `${rawDesc.slice(0, 217).trimEnd()}…` : rawDesc;

  return {
    id: book.id,
    slug: book.slug || book.id,
    title: book.title || '',
    author: book.author || '',
    description: shortDesc,
    category: book.category || '',
    categorySlug: book.categorySlug || '',
    coverImage: book.coverImage || '',
    price: Math.round(price),
    originalPrice: Number(book.originalPrice) >= price ? Math.round(Number(book.originalPrice)) : Math.round(price),
    discountPercent: Number(book.discountPercent ?? book.discount ?? 0) || 0,
    discount: Number(book.discountPercent ?? book.discount ?? 0) || 0,
    rating: Number(book.rating) || 0,
    featured: Boolean(book.featured),
    bestseller: Boolean(book.bestseller),
    createdAt: book.createdAt || null,
  };
}

/**
 * Edge-cached compact catalog proxy on the same origin as the frontend.
 * Eliminates cross-origin TLS overhead + Render cold starts and trims payload size by ~80%.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const limit = Math.min(500, Math.max(1, parseInt(String(req.query?.limit || '500'), 10) || 500));

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    const upstream = await fetch(`${API_ORIGIN}/api/books?limit=${limit}&compact=true`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      return res.status(502).json({ error: 'Upstream catalog unavailable' });
    }

    const data = await upstream.json();
    const books = Array.isArray(data?.books) ? data.books.map(slimBook).filter(Boolean) : [];

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=120, stale-while-revalidate=3600');
    return res.status(200).json({
      books,
      pagination: {
        page: 1,
        limit,
        total: books.length,
        totalPages: 1,
      },
    });
  } catch (err) {
    return res.status(504).json({
      error: 'Catalog fetch timed out',
      message: err?.message || 'Timeout',
    });
  }
}
