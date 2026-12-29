import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const SITE_ORIGIN = 'https://midusaelibrary.co.ke';
const PRIVATE_PREFIXES = ['/admin', '/dashboard', '/checkout', '/cart', '/wishlist', '/login', '/register'];
const API_ORIGIN = (
  process.env.SEO_API_ORIGIN ||
  process.env.VITE_API_ORIGIN ||
  'https://midusa-elibrary-api.onrender.com'
).replace(/\/+$/, '');

function isPrivatePath(pathname) {
  const clean = String(pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  return PRIVATE_PREFIXES.some((p) => clean === p || clean.startsWith(`${p}/`));
}

let cachedTemplate = null;

function escapeHtmlAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function loadIndexTemplate(host) {
  if (cachedTemplate) return cachedTemplate;

  const candidates = [
    path.join(process.cwd(), 'dist', 'index.html'),
    path.join(process.cwd(), 'index.html'),
  ];

  for (const filePath of candidates) {
    try {
      const content = await fs.readFile(filePath, 'utf8');
      if (content && content.includes('<div id="root">')) {
        cachedTemplate = content;
        return cachedTemplate;
      }
    } catch {
      // Try next candidate
    }
  }

  if (host) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`https://${host}/index.html`, {
        signal: controller.signal,
        headers: { 'x-seo-template-fetch': '1' },
      });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        if (html && html.includes('<div id="root">')) {
          cachedTemplate = html;
          return cachedTemplate;
        }
      }
    } catch {
      // Fall through to minimal HTML fallback
    }
  }

  return `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>MidusaElibrary</title></head><body><div id="root"></div></body></html>`;
}

function replaceOrInsertTag(html, regex, replacement) {
  if (regex.test(html)) {
    return html.replace(regex, replacement);
  }
  return html.replace('</head>', `  ${replacement}\n  </head>`);
}

export function injectSeoIntoHtml(templateHtml, seoData) {
  let html = templateHtml;

  const safeTitle = escapeHtmlText(seoData.title || 'MidusaElibrary');
  const safeTitleAttr = escapeHtmlAttr(seoData.title || 'MidusaElibrary');
  const safeDescAttr = escapeHtmlAttr(seoData.description || '');
  const safeCanonical = escapeHtmlAttr(seoData.canonicalUrl || SITE_ORIGIN);
  const safeOgType = escapeHtmlAttr(seoData.ogType || 'website');
  const safeOgImage = escapeHtmlAttr(seoData.ogImage || `${SITE_ORIGIN}/og-image.jpg`);
  const robotsValue = seoData.noindex
    ? 'noindex, nofollow'
    : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';
  const googlebotValue = seoData.noindex ? 'noindex, nofollow' : 'index, follow';

  html = replaceOrInsertTag(html, /<title[^>]*>[\s\S]*?<\/title>/i, `<title data-rh="true">${safeTitle}</title>`);
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*name=["']title["'][^>]*>/i,
    `<meta data-rh="true" name="title" content="${safeTitleAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*name=["']description["'][^>]*>/i,
    `<meta data-rh="true" name="description" content="${safeDescAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*name=["']robots["'][^>]*>/i,
    `<meta data-rh="true" name="robots" content="${robotsValue}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*name=["']googlebot["'][^>]*>/i,
    `<meta data-rh="true" name="googlebot" content="${googlebotValue}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<link[^>]*rel=["']canonical["'][^>]*>/i,
    `<link data-rh="true" rel="canonical" href="${safeCanonical}" />`
  );

  // Open Graph
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*property=["']og:type["'][^>]*>/i,
    `<meta data-rh="true" property="og:type" content="${safeOgType}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*property=["']og:url["'][^>]*>/i,
    `<meta data-rh="true" property="og:url" content="${safeCanonical}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*property=["']og:title["'][^>]*>/i,
    `<meta data-rh="true" property="og:title" content="${safeTitleAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*property=["']og:description["'][^>]*>/i,
    `<meta data-rh="true" property="og:description" content="${safeDescAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*property=["']og:image["'][^>]*>/i,
    `<meta data-rh="true" property="og:image" content="${safeOgImage}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*property=["']og:image:secure_url["'][^>]*>/i,
    `<meta data-rh="true" property="og:image:secure_url" content="${safeOgImage}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*property=["']og:image:alt["'][^>]*>/i,
    `<meta data-rh="true" property="og:image:alt" content="${safeTitleAttr}" />`
  );

  // Twitter
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*name=["']twitter:url["'][^>]*>/i,
    `<meta data-rh="true" name="twitter:url" content="${safeCanonical}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*name=["']twitter:title["'][^>]*>/i,
    `<meta data-rh="true" name="twitter:title" content="${safeTitleAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*name=["']twitter:description["'][^>]*>/i,
    `<meta data-rh="true" name="twitter:description" content="${safeDescAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*name=["']twitter:image["'][^>]*>/i,
    `<meta data-rh="true" name="twitter:image" content="${safeOgImage}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta[^>]*name=["']twitter:image:alt["'][^>]*>/i,
    `<meta data-rh="true" name="twitter:image:alt" content="${safeTitleAttr}" />`
  );

  // Replace existing static JSON-LD script in <head> with route-specific Schema.org JSON-LD
  html = html.replace(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');
  if (seoData.schema) {
    const safeJsonLd = JSON.stringify(seoData.schema).replace(/<\/script>/gi, '<\\/script>');
    html = html.replace(
      '</head>',
      `  <script data-rh="true" type="application/ld+json">${safeJsonLd}</script>\n  </head>`
    );
  }

  // Embed serialized book bootstrap payload for instant React hydration when available
  if (seoData.book && !seoData.noindex) {
    const safeBookJson = JSON.stringify(seoData.book).replace(/</g, '\\u003c');
    html = html.replace(
      '</head>',
      `  <script id="__MIDUSA_BOOK_DATA__" type="application/json">${safeBookJson}</script>\n  </head>`
    );
  }

const SSR_SHELL_STYLE = `<style id="ssr-shell-css">
  body{margin:0;background:#fafbfe;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
  #root>main{max-width:72rem;margin:0 auto;padding:2.5rem 1.25rem 3.5rem;line-height:1.6}
  #root>main nav{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem;font-size:.75rem;color:#64748b;margin-bottom:1rem}
  #root>main a{color:#1e90ff;text-decoration:none;font-weight:600}
  #root>main a:hover{text-decoration:underline}
  #root>main h1{font-size:clamp(1.5rem,3vw,2.25rem);font-weight:800;line-height:1.2;color:#0f172a;margin:0 0 .75rem;letter-spacing:-.02em}
  #root>main h2{font-size:1.25rem;font-weight:700;color:#0f172a;margin:2rem 0 .75rem}
  #root>main img{display:block;width:240px;max-width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:1rem;background:#f1f5f9;box-shadow:0 10px 25px rgba(15,23,42,.12);margin:1.25rem 0}
  #root>main p{margin:.75rem 0;color:#334155;font-size:.95rem;max-width:48rem}
  #root>main ul{list-style:none;padding:0;margin:.75rem 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:.75rem}
  #root>main li{background:#fff;border:1px solid #e2e8f0;border-radius:.75rem;padding:.75rem 1rem;font-size:.875rem;box-shadow:0 1px 2px rgba(15,23,42,.04)}
</style>`;

  // Inject styled semantic HTML inside #root for crawlers and clean first paint (replaced by React createRoot on hydration)
  if (seoData.ssrHtml) {
    html = html.replace('<div id="root"></div>', `<div id="root">${SSR_SHELL_STYLE}${seoData.ssrHtml}</div>`);
  }

  return html;
}

export default async function handler(req, res) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'midusaelibrary.co.ke';
  const rawQueryPath = Array.isArray(req.query?.path) ? req.query.path[0] : req.query?.path;
  let targetPath = rawQueryPath || '/';

  if (!rawQueryPath && req.url) {
    try {
      const parsed = new URL(req.url, SITE_ORIGIN);
      targetPath = parsed.pathname || '/';
    } catch {
      targetPath = '/';
    }
  }

  if (!targetPath.startsWith('/')) {
    targetPath = `/${targetPath}`;
  }

  const templateHtml = await loadIndexTemplate(host);
  const cleanTargetPath = targetPath.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  const userAgent = String(req.headers['user-agent'] || '');
  const isCrawler = /googlebot|storebot-google|adsbot-google|google-inspectiontool|googleother|bingbot|applebot|duckduckbot|yandexbot/i.test(
    userAgent
  );

  // Fast-path private/restricted routes directly without waiting on backend cold starts
  if (isPrivatePath(cleanTargetPath)) {
    const privateHtml = injectSeoIntoHtml(templateHtml, {
      noindex: true,
      title: 'MidusaElibrary',
      description: 'Private account and checkout area on MidusaElibrary.',
      canonicalUrl: `${SITE_ORIGIN}${cleanTargetPath}`,
      ogType: 'website',
      ogImage: `${SITE_ORIGIN}/og-image.jpg`,
      schema: null,
      ssrHtml: '',
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(privateHtml);
  }

  try {
    const controller = new AbortController();
    // Keep human browsers snappy (2.5s max wait) while giving crawlers up to 12s for Render cold starts
    const timeoutMs = isCrawler ? 12000 : 2500;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const seoRes = await fetch(
      `${API_ORIGIN}/api/seo/page?path=${encodeURIComponent(cleanTargetPath)}`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);

    if (!seoRes.ok) {
      // Never serve homepage HTML with a book/category canonical to a crawler — ask crawler to retry instead
      if (isCrawler && cleanTargetPath !== '/') {
        res.setHeader('Retry-After', '30');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).send('Service temporarily warming up. Please retry shortly.');
      }
      const fallbackCanonical = cleanTargetPath === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${cleanTargetPath}`;
      const fallbackHtml = replaceOrInsertTag(
        templateHtml,
        /<link[^>]*rel=["']canonical["'][^>]*>/i,
        `<link data-rh="true" rel="canonical" href="${escapeHtmlAttr(fallbackCanonical)}" />`
      );
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Robots-Tag', 'index, follow');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(fallbackHtml);
    }

    const seoData = await seoRes.json();

    // Permanent 301 redirect from legacy /book/:id -> canonical /books/:slug
    if (seoData.redirectUrl) {
      res.setHeader('Location', seoData.redirectUrl);
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      return res.status(301).end();
    }

    const statusCode = Number(seoData.statusCode) || 200;
    const renderedHtml = injectSeoIntoHtml(templateHtml, seoData);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (seoData.noindex) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-store');
    } else if (statusCode === 200) {
      res.setHeader('X-Robots-Tag', 'index, follow');
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    } else {
      res.setHeader('Cache-Control', 'no-store');
    }

    return res.status(statusCode).send(renderedHtml);
  } catch {
    // Ask crawlers to retry on subpage cold-start timeout instead of serving homepage HTML under a subpage canonical
    if (isCrawler && cleanTargetPath !== '/') {
      res.setHeader('Retry-After', '30');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(503).send('Service temporarily warming up. Please retry shortly.');
    }
    const fallbackCanonical = cleanTargetPath === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${cleanTargetPath}`;
    const fallbackHtml = replaceOrInsertTag(
      templateHtml,
      /<link[^>]*rel=["']canonical["'][^>]*>/i,
      `<link data-rh="true" rel="canonical" href="${escapeHtmlAttr(fallbackCanonical)}" />`
    );
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'index, follow');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(fallbackHtml);
  }
}
