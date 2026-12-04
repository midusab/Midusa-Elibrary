import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const SITE_ORIGIN = 'https://midusaelibrary.co.ke';
const API_ORIGIN = (
  process.env.SEO_API_ORIGIN ||
  process.env.VITE_API_ORIGIN ||
  'https://midusa-elibrary-api.onrender.com'
).replace(/\/+$/, '');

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

  html = replaceOrInsertTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  html = replaceOrInsertTag(
    html,
    /<meta\s+name=["']title["'][^>]*>/i,
    `<meta name="title" content="${safeTitleAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+name=["']description["'][^>]*>/i,
    `<meta name="description" content="${safeDescAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+name=["']robots["'][^>]*>/i,
    `<meta name="robots" content="${robotsValue}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+name=["']googlebot["'][^>]*>/i,
    `<meta name="googlebot" content="${googlebotValue}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<link\s+rel=["']canonical["'][^>]*>/i,
    `<link rel="canonical" href="${safeCanonical}" />`
  );

  // Open Graph
  html = replaceOrInsertTag(
    html,
    /<meta\s+property=["']og:type["'][^>]*>/i,
    `<meta property="og:type" content="${safeOgType}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+property=["']og:url["'][^>]*>/i,
    `<meta property="og:url" content="${safeCanonical}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+property=["']og:title["'][^>]*>/i,
    `<meta property="og:title" content="${safeTitleAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+property=["']og:description["'][^>]*>/i,
    `<meta property="og:description" content="${safeDescAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+property=["']og:image["'][^>]*>/i,
    `<meta property="og:image" content="${safeOgImage}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+property=["']og:image:secure_url["'][^>]*>/i,
    `<meta property="og:image:secure_url" content="${safeOgImage}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+property=["']og:image:alt["'][^>]*>/i,
    `<meta property="og:image:alt" content="${safeTitleAttr}" />`
  );

  // Twitter
  html = replaceOrInsertTag(
    html,
    /<meta\s+name=["']twitter:url["'][^>]*>/i,
    `<meta name="twitter:url" content="${safeCanonical}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+name=["']twitter:title["'][^>]*>/i,
    `<meta name="twitter:title" content="${safeTitleAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+name=["']twitter:description["'][^>]*>/i,
    `<meta name="twitter:description" content="${safeDescAttr}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+name=["']twitter:image["'][^>]*>/i,
    `<meta name="twitter:image" content="${safeOgImage}" />`
  );
  html = replaceOrInsertTag(
    html,
    /<meta\s+name=["']twitter:image:alt["'][^>]*>/i,
    `<meta name="twitter:image:alt" content="${safeTitleAttr}" />`
  );

  // Replace existing static JSON-LD script in <head> with route-specific Schema.org JSON-LD
  html = html.replace(/<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');
  if (seoData.schema) {
    const safeJsonLd = JSON.stringify(seoData.schema).replace(/<\/script>/gi, '<\\/script>');
    html = html.replace(
      '</head>',
      `  <script type="application/ld+json">${safeJsonLd}</script>\n  </head>`
    );
  }

  // Inject semantic HTML inside #root for search crawlers (replaced by React createRoot on client load)
  if (seoData.ssrHtml) {
    html = html.replace('<div id="root"></div>', `<div id="root">${seoData.ssrHtml}</div>`);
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

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const seoRes = await fetch(
      `${API_ORIGIN}/api/seo/page?path=${encodeURIComponent(targetPath)}`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);

    if (!seoRes.ok) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(templateHtml);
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
    if (statusCode === 200 && !seoData.noindex) {
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    } else {
      res.setHeader('Cache-Control', 'no-store');
    }

    return res.status(statusCode).send(renderedHtml);
  } catch {
    // Graceful fallback to SPA HTML if API is temporarily waking up
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(templateHtml);
  }
}
