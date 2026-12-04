const dns = require('dns');
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Trust proxy headers — required so ngrok / reverse-proxy forwarded HTTPS
// headers (X-Forwarded-Proto, X-Forwarded-Host) are recognised by Express.
// Without this, Safaricom's callback to your ngrok URL can be rejected.
app.set('trust proxy', 1);

// Enforce HTTPS in production reverse-proxy environments (Render, Heroku, etc.)
app.use((req, res, next) => {
  const proto = req.headers['x-forwarded-proto'];
  if (process.env.NODE_ENV === 'production' && proto && proto !== 'https') {
    return res.redirect(301, `https://${req.hostname}${req.originalUrl}`);
  }
  next();
});

// Enable Gzip/Deflate response compression for ultra-fast response transmission
app.use(compression());

// Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  hsts: {
    maxAge: 63072000,
    includeSubDomains: true,
    preload: true
  }
}));
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve local uploaded images and files statically
const path = require('path');
const fs = require('fs');
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
if (!fs.existsSync(path.join(uploadsDir, 'covers'))) {
  fs.mkdirSync(path.join(uploadsDir, 'covers'), { recursive: true });
}
if (!fs.existsSync(path.join(uploadsDir, 'pdfs'))) {
  fs.mkdirSync(path.join(uploadsDir, 'pdfs'), { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));



// Root info
app.get('/', (req, res) => {
  res.json({
    message: 'MidusaElibrary API',
    version: '1.0.0',
    status: 'running'
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Dynamic robots.txt
app.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  res.send(`User-agent: *
Allow: /
Allow: /library
Allow: /categories
Allow: /categories/
Allow: /books/
Allow: /book/
Allow: /author/
Allow: /legal
Allow: /privacy
Allow: /terms
Allow: /refund-policy
Allow: /assets/
Allow: /uploads/

Disallow: /admin
Disallow: /admin/
Disallow: /dashboard
Disallow: /dashboard/
Disallow: /checkout
Disallow: /checkout/
Disallow: /cart
Disallow: /cart/
Disallow: /wishlist
Disallow: /wishlist/
Disallow: /login
Disallow: /register
Disallow: /api/

Host: https://midusaelibrary.co.ke
Sitemap: https://midusaelibrary.co.ke/sitemap.xml
`);
});

// Dynamic XML Sitemap for Search Engines (Google, Bing, Yahoo)
// Automatically includes every published book & category from PostgreSQL
app.get('/sitemap.xml', async (req, res) => {
  try {
    const { db } = require('./config/database');
    const { slugify, toAbsoluteUrl, escapeHtml } = require('./utils/seo');
    const baseUrl = 'https://midusaelibrary.co.ke';

    const [books, categories] = await Promise.all([
      db.books.findMany({
        where: { is_published: true },
        select: {
          id: true,
          slug: true,
          title: true,
          cover_url: true,
          updated_at: true,
          created_at: true,
        },
        orderBy: { updated_at: 'desc' },
      }),
      db.categories.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          created_at: true,
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    const staticPages = [
      { loc: `${baseUrl}/`, changefreq: 'daily', priority: '1.0' },
      { loc: `${baseUrl}/library`, changefreq: 'daily', priority: '0.9' },
      { loc: `${baseUrl}/categories`, changefreq: 'weekly', priority: '0.8' },
      { loc: `${baseUrl}/legal`, changefreq: 'monthly', priority: '0.3' },
      { loc: `${baseUrl}/privacy`, changefreq: 'monthly', priority: '0.3' },
      { loc: `${baseUrl}/terms`, changefreq: 'monthly', priority: '0.3' },
      { loc: `${baseUrl}/refund-policy`, changefreq: 'monthly', priority: '0.3' },
    ];

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n`;

    // Static store pages
    for (const page of staticPages) {
      xml += `  <url>\n`;
      xml += `    <loc>${page.loc}</loc>\n`;
      xml += `    <changefreq>${page.changefreq}</changefreq>\n`;
      xml += `    <priority>${page.priority}</priority>\n`;
      xml += `  </url>\n`;
    }

    // Public category landing pages
    for (const cat of categories) {
      const catSlug = cat.slug || slugify(cat.name, 60);
      xml += `  <url>\n`;
      xml += `    <loc>${baseUrl}/categories/${escapeHtml(catSlug)}</loc>\n`;
      xml += `    <changefreq>weekly</changefreq>\n`;
      xml += `    <priority>0.8</priority>\n`;
      xml += `  </url>\n`;
    }

    // Published book detail pages (/books/:slug) — excludes unpublished books & duplicates
    const seenLocs = new Set();
    for (const book of books) {
      const bookSlug = book.slug || book.id;
      const loc = `${baseUrl}/books/${escapeHtml(bookSlug)}`;
      if (seenLocs.has(loc)) continue;
      seenLocs.add(loc);

      const dateVal = book.updated_at || book.created_at || new Date();
      const lastMod = new Date(dateVal).toISOString().split('T')[0];
      const coverAbs = book.cover_url ? escapeHtml(toAbsoluteUrl(book.cover_url)) : '';

      xml += `  <url>\n`;
      xml += `    <loc>${loc}</loc>\n`;
      xml += `    <lastmod>${lastMod}</lastmod>\n`;
      xml += `    <changefreq>weekly</changefreq>\n`;
      xml += `    <priority>0.8</priority>\n`;
      if (coverAbs) {
        xml += `    <image:image>\n`;
        xml += `      <image:loc>${coverAbs}</image:loc>\n`;
        xml += `      <image:title>${escapeHtml(book.title)}</image:title>\n`;
        xml += `    </image:image>\n`;
      }
      xml += `  </url>\n`;
    }

    xml += `</urlset>`;

    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.header('Cache-Control', 'public, max-age=900, s-maxage=1800');
    return res.send(xml);
  } catch (error) {
    console.error('Error generating dynamic sitemap:', error);
    res.status(500).send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
  }
});

// Register API Routes — each route loads independently so one failure
// does NOT prevent the others from registering
const routes = [
  { path: '/api/auth',       module: './routes/authRoutes' },
  { path: '/api/books',      module: './routes/bookRoutes' },
  { path: '/api/categories', module: './routes/categoryRoutes' },
  { path: '/api/orders',     module: './routes/orderRoutes' },
  { path: '/api/payments',   module: './payment/payment.routes' },
  { path: '/payments',       module: './payment/payment.routes' },
  { path: '/api/admin',      module: './routes/adminRoutes' },
  { path: '/api/upload',     module: './routes/uploadRoutes' },
  { path: '/api/flashsale',  module: './routes/flashSaleRoutes' },
  { path: '/api/bundles',    module: './routes/bundleRoutes' },
  { path: '/api/reviews',    module: './routes/reviewRoutes' },
  { path: '/api/authors',    module: './routes/authorRoutes' },
  { path: '/api/seo',        module: './routes/seoRoutes' },
];

routes.forEach(({ path, module }) => {
  try {
    app.use(path, require(module));
    console.log(`✓ Route registered: ${path}`);
  } catch (e) {
    console.error(`✗ Failed to register route ${path}:`, e.message);
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    error: 'Something went wrong!',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Process safety handlers
process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION]:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED REJECTION]:', reason);
});

// ─── Redis Async Background Workers ─────────────────────────────
const { registerWorker, delCache } = require('./config/redis');
const { db } = require('./config/database');
const { calculateAndApplyCatalogPricing } = require('./services/pricingEngine');

const isUuid = (str) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));

// Worker 1: Asynchronous Book Click & View Aggregation
registerWorker('record_book_click', async (payload) => {
  try {
    const { bookId, visitorId, userId } = payload || {};
    if (!bookId) return;

    await db.books.update({
      where: { id: bookId },
      data: { clicks_count: { increment: 1 } }
    });

    await db.book_clicks.create({
      data: {
        book_id: bookId,
        visitor_id: visitorId || null,
        user_id: isUuid(userId) ? userId : null
      }
    });

    await delCache('admin:analytics');
  } catch (err) {
    // Non-fatal logging for async worker
    console.warn('[Worker: record_book_click]:', err.message);
  }
}, 1000);

// Worker 2: Asynchronous Site Visit & Pageview Tracking
registerWorker('record_site_visit', async (payload) => {
  try {
    const { visitorId, userId, pagePath, referrer } = payload || {};
    const cleanPath = String(pagePath || '/').slice(0, 200);
    if (cleanPath.startsWith('/admin')) return;

    await db.site_visits.create({
      data: {
        visitor_id: visitorId || null,
        user_id: isUuid(userId) ? userId : null,
        page_path: cleanPath,
        referrer: referrer || null
      }
    });

    await delCache('admin:analytics');
  } catch (err) {
    // Non-fatal logging for async worker
    console.warn('[Worker: record_site_visit]:', err.message);
  }
}, 1000);

// Scheduled 24-hour reset for per-book daily click counters (resets at midnight UTC)
// Keeps 30 days of historical book_clicks events for per-day admin analytics
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const CLICK_HISTORY_RETENTION_DAYS = 30;
function scheduleDailyClickReset() {
  const now = new Date();
  const nextMidnight = new Date(now);
  nextMidnight.setUTCHours(24, 0, 0, 0); // Next UTC midnight
  const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

  setTimeout(async function resetClicks() {
    try {
      // Reset cumulative clicks_count on all books so daily per-book counter starts fresh
      await db.books.updateMany({
        data: { clicks_count: 0 }
      });

      // Prune raw click events older than 30 days while retaining daily click history
      const cutoff = new Date(Date.now() - CLICK_HISTORY_RETENTION_DAYS * ONE_DAY_MS);
      await db.book_clicks.deleteMany({
        where: { created_at: { lt: cutoff } }
      });

      // Automatically refresh behavior-driven prices & discounts based on customer purchasing & click telemetry
      const pricingSummary = await calculateAndApplyCatalogPricing().catch((pErr) => {
        console.warn('[Daily Auto-Pricing] Notice:', pErr.message);
        return null;
      });
      if (pricingSummary) {
        console.log(`[Daily Auto-Pricing] Evaluated ${pricingSummary.totalBooks} books, updated ${pricingSummary.updatedCount}.`);
      }

      console.log('[Daily Reset] Book clicks reset successfully at', new Date().toISOString());
    } catch (err) {
      console.error('[Daily Reset] Error resetting book clicks:', err.message);
    }
    // Schedule next run in exactly 24 hours
    setTimeout(resetClicks, ONE_DAY_MS);
  }, msUntilMidnight);
}

scheduleDailyClickReset();

// Start server if run directly
if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port ${PORT} (http://localhost:${PORT})`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`M-Pesa Callback URL: ${process.env.MPESA_CALLBACK_URL || '⚠ NOT SET'}`);
  });
}

module.exports = app;
