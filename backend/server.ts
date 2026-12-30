import dns from 'dns';
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { db } from './config/database';
import { calculateAndApplyCatalogPricing } from './services/pricingEngine';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { registerWorker, delCache } = require('./config/redis');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { slugify, toAbsoluteUrl, escapeHtml } = require('./utils/seo');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { warmAccessToken, resolveMpesaCallbackUrl } = require('./payment/mpesa');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { resolveIpLocation, parseUserAgent } = require('./utils/visitTracking');

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.set('trust proxy', 1);

app.use((req: Request, res: Response, next: NextFunction) => {
  const proto = req.headers['x-forwarded-proto'];
  if (process.env.NODE_ENV === 'production' && proto && proto !== 'https') {
    return res.redirect(301, `https://${req.hostname}${req.originalUrl}`);
  }
  next();
});

app.use(compression());
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    hsts: {
      maxAge: 63072000,
      includeSubDomains: true,
      preload: true,
    },
  })
);
const ALLOWED_ORIGINS = [
  'https://midusaelibrary.co.ke',
  'https://www.midusaelibrary.co.ke',
  'https://midusaelibrary.vercel.app',
  'https://midusa-elibrary.vercel.app',
  ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL.trim().replace(/\/$/, '')] : []),
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server requests (M-Pesa/Paystack webhooks, curl, health checks)
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/$/, '');
      const isAllowed =
        ALLOWED_ORIGINS.includes(normalized) ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalized) ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized);
      if (isAllowed) return callback(null, true);
      return callback(new Error('CORS origin not allowed'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-paystack-signature', 'x-guest-order-token'],
  })
);

// Sliding-window rate limiter for authentication endpoints (30 requests / 15 min per IP)
const authRateMap = new Map<string, { count: number; resetAt: number }>();
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_MAX_REQUESTS = 30;
const MAX_AUTH_RATE_ENTRIES = 2000;

function pruneAuthRateMap() {
  const now = Date.now();
  for (const [k, v] of authRateMap.entries()) {
    if (now > v.resetAt) authRateMap.delete(k);
  }
  while (authRateMap.size > MAX_AUTH_RATE_ENTRIES) {
    const oldest = authRateMap.keys().next().value;
    if (oldest === undefined) break;
    authRateMap.delete(oldest);
  }
}
setInterval(pruneAuthRateMap, 5 * 60 * 1000).unref();

app.use('/api/auth', (req: Request, res: Response, next: NextFunction) => {
  if (req.method === 'GET' && (req.path === '/session' || req.path === '/me')) {
    return next();
  }
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = authRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    if (authRateMap.size >= MAX_AUTH_RATE_ENTRIES) {
      pruneAuthRateMap();
    }
    authRateMap.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS });
    return next();
  }
  entry.count += 1;
  if (entry.count > AUTH_MAX_REQUESTS) {
    return res.status(429).json({
      error: 'Too many authentication attempts. Please wait a few minutes and try again.',
    });
  }
  return next();
});
app.use(morgan('dev'));
app.use(
  express.json({
    verify: (req, _res, buf) => {
      // Preserve exact raw payload bytes for cryptographic HMAC-SHA512 Paystack webhook verification
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true }));

// Serve ONLY public cover images statically — never expose raw PDFs publicly
const backendRootDir = path.basename(__dirname) === 'dist' ? path.resolve(__dirname, '..') : __dirname;
const uploadsDir = path.join(backendRootDir, 'uploads');
const coversDir = path.join(uploadsDir, 'covers');
const pdfsDir = path.join(uploadsDir, 'pdfs');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(coversDir)) fs.mkdirSync(coversDir, { recursive: true });
if (!fs.existsSync(pdfsDir)) fs.mkdirSync(pdfsDir, { recursive: true });
app.use('/uploads/covers', express.static(coversDir));

app.get('/', (_req: Request, res: Response) => {
  res.json({
    message: 'MidusaElibrary API',
    version: '2.0.0-ts',
    status: 'running',
  });
});

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

app.get('/robots.txt', (_req: Request, res: Response) => {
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

app.get('/sitemap.xml', async (_req: Request, res: Response) => {
  try {
    const baseUrl = 'https://midusaelibrary.co.ke';

    const [books, categories] = await Promise.all([
      db.books.findMany({
        where: { is_published: true },
        select: {
          id: true,
          slug: true,
          title: true,
          author: true,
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

    for (const page of staticPages) {
      xml += `  <url>\n`;
      xml += `    <loc>${page.loc}</loc>\n`;
      xml += `    <changefreq>${page.changefreq}</changefreq>\n`;
      xml += `    <priority>${page.priority}</priority>\n`;
      xml += `  </url>\n`;
    }

    for (const cat of categories) {
      const catSlug = cat.slug || slugify(cat.name, 60);
      xml += `  <url>\n`;
      xml += `    <loc>${baseUrl}/categories/${escapeHtml(catSlug)}</loc>\n`;
      xml += `    <changefreq>weekly</changefreq>\n`;
      xml += `    <priority>0.8</priority>\n`;
      xml += `  </url>\n`;
    }

    const seenLocs = new Set<string>();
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
        xml += `      <image:title>${escapeHtml(book.author && book.author.trim().toLowerCase() !== book.title.trim().toLowerCase() ? `${book.title} by ${book.author.trim()}` : book.title)}</image:title>\n`;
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
    return res
      .status(500)
      .send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
  }
});

// Google Merchant Center RSS 2.0 XML Product Feed for Shopping Tab Free Listings
app.get('/merchant-feed.xml', async (_req: Request, res: Response) => {
  try {
    const baseUrl = 'https://midusaelibrary.co.ke';
    const books = await db.books.findMany({
      where: { is_published: true },
      include: { categories: true },
      orderBy: { updated_at: 'desc' },
    });

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">\n`;
    xml += `  <channel>\n`;
    xml += `    <title>MidusaElibrary eBooks Catalog</title>\n`;
    xml += `    <link>${baseUrl}</link>\n`;
    xml += `    <description>Digital eBooks &amp; instant PDF downloads on MidusaElibrary Kenya</description>\n`;

    for (const book of books) {
      const price = Math.max(1, Number(book.price) || 0);
      if (!book.title || !price) continue;

      const slug = book.slug || book.id;
      const sku = `MEL-${String(book.id || slug).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toUpperCase()}`;
      const link = `${baseUrl}/books/${escapeHtml(slug)}`;
      const imageLink = escapeHtml(toAbsoluteUrl(book.cover_url));
      const cleanTitle = escapeHtml(
        String(book.author ? `${book.title} by ${book.author} (eBook PDF)` : `${book.title} (eBook PDF)`).slice(0, 150)
      );
      const rawDesc = String(book.description || `Instant digital PDF edition of ${book.title} on MidusaElibrary Kenya.`)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 4500);
      const cleanDesc = escapeHtml(rawDesc);
      const cleanIsbn = String(book.isbn || '').replace(/[^0-9]/g, '');
      const hasValidGtin = /^\d{13}$/.test(cleanIsbn);
      const productType = escapeHtml(book.categories?.name ? `Books > eBooks > ${book.categories.name}` : 'Books > eBooks');

      xml += `    <item>\n`;
      xml += `      <g:id>${escapeHtml(sku)}</g:id>\n`;
      xml += `      <g:title>${cleanTitle}</g:title>\n`;
      xml += `      <g:description>${cleanDesc}</g:description>\n`;
      xml += `      <g:link>${link}</g:link>\n`;
      xml += `      <g:image_link>${imageLink}</g:image_link>\n`;
      xml += `      <g:availability>in_stock</g:availability>\n`;
      xml += `      <g:price>${price.toFixed(2)} KES</g:price>\n`;
      xml += `      <g:condition>new</g:condition>\n`;
      xml += `      <g:brand>MidusaElibrary</g:brand>\n`;
      xml += `      <g:google_product_category>Media &gt; Books &gt; E-books</g:google_product_category>\n`;
      xml += `      <g:product_type>${productType}</g:product_type>\n`;
      if (hasValidGtin) {
        xml += `      <g:gtin>${cleanIsbn}</g:gtin>\n`;
      } else {
        xml += `      <g:identifier_exists>no</g:identifier_exists>\n`;
      }
      xml += `      <g:shipping>\n`;
      xml += `        <g:country>KE</g:country>\n`;
      xml += `        <g:service>Instant Digital Download</g:service>\n`;
      xml += `        <g:price>0.00 KES</g:price>\n`;
      xml += `      </g:shipping>\n`;
      xml += `    </item>\n`;
    }

    xml += `  </channel>\n`;
    xml += `</rss>`;

    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.header('Cache-Control', 'public, max-age=900, s-maxage=1800');
    return res.send(xml);
  } catch (error) {
    console.error('Error generating Merchant Center feed:', error);
    return res
      .status(500)
      .send('<?xml version="1.0" encoding="UTF-8"?><rss xmlns:g="http://base.google.com/ns/1.0" version="2.0"><channel></channel></rss>');
  }
});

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

routes.forEach(({ path: routePath, module: modPath }) => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    app.use(routePath, require(modPath));
    console.log(`✓ Route registered: ${routePath}`);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`✗ Failed to register route ${routePath}:`, msg);
  }
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err.stack);
  res.status(500).json({
    error: 'Something went wrong!',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error',
  });
});

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION]:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED REJECTION]:', reason);
});

const isUuid = (str: unknown): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));

registerWorker(
  'record_book_click',
  async (payload?: { bookId?: string; visitorId?: string; userId?: string }) => {
    try {
      const { bookId, visitorId, userId } = payload || {};
      if (!bookId) return;

      await db.books.update({
        where: { id: bookId },
        data: { clicks_count: { increment: 1 } },
      });

      await db.book_clicks.create({
        data: {
          book_id: bookId,
          visitor_id: visitorId || null,
          user_id: isUuid(userId) ? (userId as string) : null,
        },
      });

      await delCache('admin:analytics');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[Worker: record_book_click]:', msg);
    }
  },
  1000
);

registerWorker(
  'record_site_visit',
  async (payload?: {
    visitorId?: string;
    userId?: string;
    pagePath?: string;
    referrer?: string;
    ipAddress?: string;
    userAgent?: string;
    proxyGeo?: { city?: string; region?: string; country?: string; countryCode?: string };
    clientGeo?: { city?: string; region?: string; countryName?: string; countryCode?: string };
    accountName?: string;
    accountEmail?: string;
  }) => {
    try {
      const {
        visitorId,
        userId,
        pagePath,
        referrer,
        ipAddress,
        userAgent,
        proxyGeo,
        clientGeo,
        accountName,
        accountEmail,
      } = payload || {};
      const cleanPath = String(pagePath || '/').slice(0, 200);
      if (cleanPath.startsWith('/admin')) return;

      const parsedDevice = parseUserAgent(userAgent || '');
      const geo = await resolveIpLocation(ipAddress || '', proxyGeo || {}, clientGeo || {});

      let resolvedUserId: string | null = isUuid(userId) ? (userId as string) : null;
      let resolvedAccountName = accountName ? String(accountName).trim().slice(0, 120) : null;
      let resolvedAccountEmail = accountEmail ? String(accountEmail).trim().toLowerCase().slice(0, 180) : null;

      // Resolve authoritative user record from DB when possible
      if (resolvedUserId && (!resolvedAccountEmail || !resolvedAccountName)) {
        const found = await db.users
          .findUnique({
            where: { id: resolvedUserId },
            select: { id: true, fullname: true, email: true },
          })
          .catch(() => null);
        if (found) {
          resolvedAccountName = resolvedAccountName || found.fullname || null;
          resolvedAccountEmail = resolvedAccountEmail || found.email || null;
        }
      } else if (!resolvedUserId && resolvedAccountEmail) {
        const foundByEmail = await db.users
          .findUnique({
            where: { email: resolvedAccountEmail },
            select: { id: true, fullname: true, email: true },
          })
          .catch(() => null);
        if (foundByEmail) {
          resolvedUserId = foundByEmail.id;
          resolvedAccountName = resolvedAccountName || foundByEmail.fullname || null;
          resolvedAccountEmail = foundByEmail.email;
        }
      }

      await db.site_visits.create({
        data: {
          visitor_id: visitorId || null,
          user_id: resolvedUserId,
          page_path: cleanPath,
          referrer: referrer ? String(referrer).slice(0, 300) : null,
          ip_address: ipAddress ? String(ipAddress).slice(0, 64) : null,
          location: geo.location || null,
          country: geo.country || null,
          country_code: geo.countryCode || null,
          region: geo.region || null,
          city: geo.city || null,
          device_type: parsedDevice.deviceType || null,
          browser: parsedDevice.browser || null,
          os: parsedDevice.os || null,
          user_agent: userAgent ? String(userAgent).slice(0, 500) : null,
          account_name: resolvedAccountName,
          account_email: resolvedAccountEmail,
        },
      });

      await delCache('admin:analytics');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[Worker: record_site_visit]:', msg);
    }
  },
  1000
);

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const CLICK_HISTORY_RETENTION_DAYS = 30;
function scheduleDailyClickReset() {
  const now = new Date();
  const nextMidnight = new Date(now);
  nextMidnight.setUTCHours(24, 0, 0, 0);
  const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

  setTimeout(async function resetClicks() {
    try {
      await db.books.updateMany({
        data: { clicks_count: 0 },
      });

      const cutoff = new Date(Date.now() - CLICK_HISTORY_RETENTION_DAYS * ONE_DAY_MS);
      await db.book_clicks.deleteMany({
        where: { created_at: { lt: cutoff } },
      });

      const pricingSummary = await calculateAndApplyCatalogPricing().catch((pErr: unknown) => {
        const msg = pErr instanceof Error ? pErr.message : String(pErr);
        console.warn('[Daily Auto-Pricing] Notice:', msg);
        return null;
      });
      if (pricingSummary) {
        console.log(
          `[Daily Auto-Pricing] Evaluated ${pricingSummary.totalBooks} books, updated ${pricingSummary.updatedCount}.`
        );
      }

      console.log('[Daily Reset] Book clicks reset successfully at', new Date().toISOString());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Daily Reset] Error resetting book clicks:', msg);
    }
    setTimeout(resetClicks, ONE_DAY_MS);
  }, msUntilMidnight);
}

scheduleDailyClickReset();

export function startServer() {
  return app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port ${PORT} (http://localhost:${PORT})`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`M-Pesa Callback URL: ${resolveMpesaCallbackUrl()}`);
    // Pre-warm Daraja OAuth token on boot & every 45 mins so STK Push has zero OAuth latency
    warmAccessToken();
    setInterval(() => {
      warmAccessToken();
    }, 45 * 60 * 1000).unref();
    console.log(
      `Paystack Gateway: ${
        process.env.PAYSTACK_SECRET_KEY
          ? `Enabled (${process.env.PAYSTACK_SECRET_KEY.startsWith('sk_live_') ? 'LIVE' : 'TEST'})`
          : '⚠ PAYSTACK_SECRET_KEY not set'
      }`
    );
  });
}

if (require.main === module) {
  startServer();
}

export default app;
module.exports = Object.assign(app, { default: app, startServer });
