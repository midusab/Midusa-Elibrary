# MidusaElibrary — SEO Architecture, Deployment & Google Search Console Guide

## 1. SEO Architecture Overview

- **Canonical Storefront Origin**: `https://midusaelibrary.co.ke`
- **Individual Book URLs**: `https://midusaelibrary.co.ke/books/<slug>` (for example `/books/the-5-am-club`)
  - Legacy `/book/<uuid>` links automatically resolve the canonical slug and redirect (`301` on server / `navigate(..., { replace: true })` on client) to `/books/<slug>`.
- **Category Landing URLs**: `https://midusaelibrary.co.ke/categories/<slug>` (for example `/categories/personal-development`)
- **Crawler HTML Prerendering on Vercel**:
  - `frontend/vercel.json` routes public HTML URLs (`/books/:slug`, `/book/:id`, `/categories`, `/categories/:slug`, `/library`, `/author/:name`, `/legal`, `/privacy`, `/terms`, `/refund-policy`) to the Vercel Serverless Function `frontend/api/seo-render.js`.
  - `frontend/api/seo-render.js` calls `GET https://midusa-elibrary-api.onrender.com/api/seo/page?path=<pathname>`, injects the page's unique `<title>`, `<meta name="description">`, `<link rel="canonical">`, Open Graph, Twitter Card, Schema.org JSON-LD, and semantic `<div id="root">` HTML, and returns proper HTTP status codes (`200`, `301`, or `404`).
  - React 19 hydrates cleanly in the user's browser with zero change to interactive features, cart, auth, or M-PESA checkout.
- **Dynamic Sitemap & Robots**:
  - `https://midusaelibrary.co.ke/sitemap.xml` is proxied to the Express backend (`/sitemap.xml`), which dynamically queries PostgreSQL/Supabase for all **published** books (`is_published = true`) and categories, excluding unpublished drafts, admin routes, auth routes, checkout/cart, and duplicate URLs.
  - `https://midusaelibrary.co.ke/robots.txt` explicitly allows `/`, `/books/`, `/categories/`, `/library`, `/author/`, and disallows `/admin`, `/dashboard`, `/checkout`, `/cart`, `/wishlist`, `/login`, `/register`, and `/api/`.

---

## 2. Database Migration & Environment Variables

### Database Migration (Already Applied on Live PostgreSQL)
New columns added via `backend/prisma/schema.prisma` and `backend/scripts/setup-seo-fields.js`:
- `books`: `slug` (unique), `isbn`, `seo_title`, `seo_description`, `is_published` (default `true`)
- `categories`: `slug` (unique), `description`, `seo_title`, `seo_description`

If deploying to a fresh database instance:
```bash
cd backend
npx prisma generate
node scripts/setup-seo-fields.js
```

### Environment Variables
- **Backend (Render)**:
  - `DATABASE_URL` / `DIRECT_URL` (existing Supabase/PostgreSQL connection strings)
  - `SITE_ORIGIN` (optional, defaults to `https://midusaelibrary.co.ke`)
- **Frontend / Vercel Serverless Prerender**:
  - `SEO_API_ORIGIN` (optional, defaults to `https://midusa-elibrary-api.onrender.com`)
  - `VITE_API_URL` (existing backend API URL for Vite client bundle)

---

## 3. Google Search Console Verification & Setup

1. **Verify Domain Ownership**
   - `frontend/index.html` already includes the `<meta name="google-site-verification" ...>` tags for this property.
   - Alternatively, in Google Search Console (`https://search.google.com/search-console`), add a **Domain** property for `midusaelibrary.co.ke` via DNS TXT record or **URL prefix** for `https://midusaelibrary.co.ke/` using the HTML tag verification method.

2. **Submit the Dynamic XML Sitemap**
   - In Google Search Console left sidebar, open **Indexing -> Sitemaps**.
   - Enter `sitemap.xml` so the full URL submitted is:
     `https://midusaelibrary.co.ke/sitemap.xml`
   - Click **Submit** and verify status changes to **Success** with discovered URLs count.
   - Confirm `robots.txt` allows crawling using Search Console -> **Settings -> robots.txt**.

3. **Inspect & Request Indexing for Priority Pages**
   - Note: Appearing in `sitemap.xml` notifies Google that URLs exist; **it does not guarantee immediate indexing**.
   - Use **URL Inspection** at the top of Search Console to test key URLs such as:
     - `https://midusaelibrary.co.ke/`
     - `https://midusaelibrary.co.ke/categories/finance`
     - `https://midusaelibrary.co.ke/books/the-5-am-club` (replace with any live slug)
   - Click **Test Live URL** to verify Googlebot receives HTTP `200`, the book-specific `<title>`, canonical tag, and Product JSON-LD, then click **Request Indexing**.

4. **Validate Rich Results (Product / Book JSON-LD)**
   - Open Google's Rich Results Test (`https://search.google.com/test/rich-results`) and test a live `/books/<slug>` URL.
   - Verify the `Book` / `Product` + `Offer` (`KES` currency, `InStock`, seller `MidusaElibrary`) structured data parses with zero errors.

5. **Monitoring Organic Performance & Indexing Health**
   - **Performance -> Search results**: track **Total clicks**, **Total impressions**, **Average CTR**, and **Average position** by query (e.g., `"The 5 AM Club ebook Kenya"`) and by page (`/books/...` and `/categories/...`).
   - **Indexing -> Pages**: monitor **Indexed** vs **Not indexed** reasons (check for accidental `404`, redirect, or duplicate canonical warnings).
   - **Experience -> Core Web Vitals & Mobile Usability**: track **LCP**, **INP**, and **CLS** across mobile and desktop book landing pages.

---

## 4. Admin Workflow for New Books & Categories

When an administrator adds or edits a book in **Admin Dashboard -> Book Modal**:
1. A unique, URL-safe `slug` (for example `/books/atomic-habits`) is generated automatically from the book title if not manually overridden.
2. Default SEO title, meta description, canonical URL, Open Graph tags, and Schema.org JSON-LD are generated automatically from real database fields (`title`, `author`, `category`, `price`, `description`, `isbn`, and genuine user reviews if any exist).
3. Under **SEO & Publishing Settings**, admins can optionally override the slug, ISBN, custom SEO title, custom meta description, or uncheck **Published & Search Indexable** to keep drafts out of public pages and `sitemap.xml`.
