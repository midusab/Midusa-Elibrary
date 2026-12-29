import { API_BASE_URL, authHeader } from './client';
import { DEFAULT_BOOKS } from '../../data/books';
import { searchAndRankBooks } from '../../utils/search';
import type { Book } from '../../types';

// Memory cache
const booksCache = new Map();
// In-flight request deduplication
const pendingRequests = new Map();

const CACHE_TTL_MS = 60 * 1000; // 1 min fresh
const STALE_TTL_MS = 24 * 60 * 60 * 1000; // 24h stale-while-revalidate in localStorage for instant mobile revisit

const STORAGE_PREFIX = 'elib_bcache_v3_';

function isCompactCatalogQuery(params: BookQueryParams = {}) {
  return (
    Boolean(params.compact) &&
    !params.search &&
    (!params.category || params.category === 'all') &&
    !params.sortBy &&
    !params.featured &&
    !params.bestseller &&
    !params.page
  );
}

function getPersistentStorage(key: string) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage errors
  }
  return null;
}

function setPersistentStorage(key: string, entry: any) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Quota exceeded or private browsing
  }
}

function sanitizeBackendBook(book) {
  if (!book || typeof book !== 'object') return book;
  const price = Number(book.price);
  const validPrice = Number.isFinite(price) && price > 0 ? Math.round(price) : 0;
  const rawOrig = Number(book.originalPrice);
  const validOrig = Number.isFinite(rawOrig) && rawOrig >= validPrice ? Math.round(rawOrig) : validPrice;
  const rawDiscount = Number(book.discountPercent ?? book.discount ?? 0);
  const validDiscount = Number.isFinite(rawDiscount) && rawDiscount >= 0 ? Math.round(rawDiscount) : 0;
  return {
    ...book,
    price: validPrice,
    originalPrice: validOrig,
    discount: validDiscount,
    discountPercent: validDiscount,
  };
}

function getStorage(key) {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function setStorage(key, entry) {
  try {
    sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Quota exceeded or private browsing
  }
}

export function clearBooksCache() {
  booksCache.clear();
  pendingRequests.clear();
  try {
    Object.keys(sessionStorage).forEach((k) => {
      if (k.startsWith(STORAGE_PREFIX)) sessionStorage.removeItem(k);
    });
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith(STORAGE_PREFIX)) localStorage.removeItem(k);
    });
  } catch {
    // Ignore storage errors
  }
}

/**
 * Synchronously read cached books (memory -> sessionStorage -> localStorage)
 * so landing pages render instantly on frame 1 with zero skeleton flash.
 */
export function getCachedBooksSync(params: BookQueryParams = {}): Book[] | null {
  const cacheKey = getCacheKey(params);
  let cached = booksCache.get(cacheKey);
  if (!cached) {
    cached = getStorage(cacheKey) || (isCompactCatalogQuery(params) ? getPersistentStorage(cacheKey) : null);
    if (cached) booksCache.set(cacheKey, cached);
  }
  if (cached && Array.isArray(cached?.data?.books) && cached.data.books.length > 0) {
    if (Date.now() - cached.timestamp < STALE_TTL_MS) {
      return cached.data.books;
    }
  }
  return null;
}

function getCacheKey(params = {}) {
  return JSON.stringify(params);
}

function indexBooks(booksList) {
  if (!Array.isArray(booksList)) return;
  const now = Date.now();
  for (const b of booksList) {
    if (b && b.id) {
      const singleKey = `single_${b.id}`;
      booksCache.set(singleKey, { data: b, timestamp: now });
      setStorage(singleKey, { data: b, timestamp: now });
      if (b.slug && b.slug !== b.id) {
        const slugKey = `single_${b.slug}`;
        booksCache.set(slugKey, { data: b, timestamp: now });
        setStorage(slugKey, { data: b, timestamp: now });
      }
    }
  }
}

/**
 * Read SSR-embedded book payload injected by /api/seo-render when available.
 */
export function getSsrBookData(identifier) {
  if (typeof document === 'undefined' || !identifier) return null;
  try {
    const el = document.getElementById('__MIDUSA_BOOK_DATA__');
    if (!el || !el.textContent) return null;
    const parsed = JSON.parse(el.textContent);
    if (!parsed || !parsed.id) return null;
    const target = String(identifier).trim().toLowerCase();
    const matchesId = String(parsed.id).toLowerCase() === target;
    const matchesSlug = parsed.slug && String(parsed.slug).toLowerCase() === target;
    return matchesId || matchesSlug ? parsed : null;
  } catch {
    return null;
  }
}

export interface BookQueryParams {
  search?: string;
  category?: string;
  sortBy?: string;
  sortOrder?: string;
  featured?: boolean;
  bestseller?: boolean;
  limit?: number | string;
  page?: number | string;
  compact?: boolean;
}

interface BooksApiError extends Error {
  status?: number;
  code?: string;
  isTransient?: boolean;
}

function filterFallbackBooks(params: BookQueryParams = {}) {
  let list = [...DEFAULT_BOOKS];
  if (params.search) {
    const s = params.search.toLowerCase();
    list = list.filter(b => b.title.toLowerCase().includes(s) || b.author.toLowerCase().includes(s));
  }
  if (params.category && params.category !== 'all') {
    list = list.filter(b => b.category.toLowerCase() === params.category!.toLowerCase());
  }
  if (params.featured) {
    list = list.filter(b => b.featured);
  }
  if (params.bestseller) {
    list = list.filter(b => b.bestseller);
  }
  if (params.limit) {
    list = list.slice(0, parseInt(String(params.limit), 10));
  }
  return {
    books: list,
    total: list.length,
    pagination: { page: 1, limit: Number(params.limit) || list.length, total: list.length, totalPages: 1 }
  };
}

/**
 * Perform actual network fetch for books
 */
async function fetchBooksFromNetwork(params, cacheKey) {
  const query = new URLSearchParams();
  if (params.category && params.category !== 'all') query.append('category', params.category);
  if (params.search) query.append('search', params.search);
  if (params.sortBy) query.append('sortBy', params.sortBy);
  if (params.featured) query.append('featured', 'true');
  if (params.bestseller) query.append('bestseller', 'true');
  if (params.limit) query.append('limit', params.limit);
  if (params.page) query.append('page', params.page);
  if (params.compact) query.append('compact', 'true');

  let res: Response | null = null;
  const isProdBrowser =
    typeof window !== 'undefined' &&
    !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);

  // Fast path: use same-origin Vercel Edge CDN cached catalog proxy on production
  if (isProdBrowser && isCompactCatalogQuery(params)) {
    try {
      const limitParam = params.limit ? `?limit=${encodeURIComponent(String(params.limit))}` : '';
      const edgeRes = await fetch(`/api/catalog${limitParam}`);
      if (edgeRes.ok) {
        const ct = edgeRes.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          res = edgeRes;
        }
      }
    } catch {
      // Fall back to direct backend API
    }
  }

  if (!res) {
    res = await fetch(`${API_BASE_URL}/books?${query.toString()}`);
  }

  if (res.ok) {
    const data = await res.json();
    if (Array.isArray(data.books)) {
      const sanitizedBooks = data.books
        .map(sanitizeBackendBook)
        .filter((b) => b && b.price > 0);
      const result = {
        books: sanitizedBooks,
        total: data.pagination?.total ?? sanitizedBooks.length,
        pagination: data.pagination || null
      };
      const entry = { data: result, timestamp: Date.now() };
      booksCache.set(cacheKey, entry);
      setStorage(cacheKey, entry);
      if (isCompactCatalogQuery(params)) {
        setPersistentStorage(cacheKey, entry);
      }
      indexBooks(sanitizedBooks);
      return result;
    }
  }

  const fallback = filterFallbackBooks(params);
  const entry = { data: fallback, timestamp: Date.now() };
  booksCache.set(cacheKey, entry);
  setStorage(cacheKey, entry);
  return fallback;
}

/**
 * Fetch books from backend API with SWR caching, request deduplication, and indexing
 */
export async function getBooks(params: BookQueryParams = {}) {
  const cacheKey = getCacheKey(params);
  const now = Date.now();

  // 1. Check in-memory cache
  let cached = booksCache.get(cacheKey);

  // 2. Check session/local storage cache if memory missed
  if (!cached) {
    cached = getStorage(cacheKey) || (isCompactCatalogQuery(params) ? getPersistentStorage(cacheKey) : null);
    if (cached) booksCache.set(cacheKey, cached);
  }

  if (cached) {
    const age = now - cached.timestamp;
    // Fresh cache: return instantly
    if (age < CACHE_TTL_MS) {
      return cached.data;
    }
    // Stale cache (within 5 minutes): return immediately and revalidate in background
    if (age < STALE_TTL_MS) {
      if (!pendingRequests.has(cacheKey)) {
        const bgPromise = fetchBooksFromNetwork(params, cacheKey)
          .catch((err) => console.warn('Background books revalidation notice:', err.message))
          .finally(() => pendingRequests.delete(cacheKey));
        pendingRequests.set(cacheKey, bgPromise);
      }
      return cached.data;
    }
  }

  // 3. Deduplicate concurrent network requests
  if (pendingRequests.has(cacheKey)) {
    return pendingRequests.get(cacheKey);
  }

  const reqPromise = fetchBooksFromNetwork(params, cacheKey)
    .catch((err) => {
      console.warn('Backend books query offline, using catalog fallback:', err.message);
      const fallback = filterFallbackBooks(params);
      return fallback;
    })
    .finally(() => pendingRequests.delete(cacheKey));

  pendingRequests.set(cacheKey, reqPromise);
  return reqPromise;
}

// Complete compact catalog index for instant 0ms search across ALL books
const FULL_SEARCH_INDEX_PARAMS = { limit: 500, compact: true };
let fullSearchIndex = null;
let fullSearchIndexTime = 0;
let fullSearchIndexPromise = null;
const SEARCH_INDEX_TTL_MS = 120 * 1000; // 2 min

/**
 * Pre-warm the COMPLETE compact catalog index in the background (e.g. on search input focus)
 * so every keystroke across all 200+ books resolves in 0ms from memory with typo tolerance.
 */
export function prefetchBooksCatalog() {
  const now = Date.now();
  if (fullSearchIndex && now - fullSearchIndexTime < SEARCH_INDEX_TTL_MS) {
    return Promise.resolve(fullSearchIndex);
  }
  if (fullSearchIndexPromise) return fullSearchIndexPromise;

  const stored = getStorage(getCacheKey(FULL_SEARCH_INDEX_PARAMS));
  if (stored && Array.isArray(stored?.data?.books) && stored.data.books.length > 0 && now - stored.timestamp < SEARCH_INDEX_TTL_MS) {
    fullSearchIndex = stored.data.books;
    fullSearchIndexTime = stored.timestamp;
    return Promise.resolve(fullSearchIndex);
  }

  fullSearchIndexPromise = getBooks(FULL_SEARCH_INDEX_PARAMS)
    .then((res) => {
      if (Array.isArray(res?.books) && res.books.length > 0) {
        fullSearchIndex = res.books;
        fullSearchIndexTime = Date.now();
      }
      return fullSearchIndex;
    })
    .catch(() => fullSearchIndex)
    .finally(() => {
      fullSearchIndexPromise = null;
    });

  return fullSearchIndexPromise;
}

/**
 * Instant synchronous local search if the complete catalog index is already warmed.
 * Returns null if the complete index is not ready yet.
 */
export function searchBooksInstantSync(query, limit = 6) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 1) return [];
  if (fullSearchIndex && fullSearchIndex.length > 0) {
    return searchAndRankBooks(fullSearchIndex, trimmed, limit);
  }
  const stored = getStorage(getCacheKey(FULL_SEARCH_INDEX_PARAMS));
  if (stored && Array.isArray(stored?.data?.books) && stored.data.books.length > 0) {
    fullSearchIndex = stored.data.books;
    fullSearchIndexTime = stored.timestamp;
    return searchAndRankBooks(fullSearchIndex, trimmed, limit);
  }
  return null;
}

/**
 * Fast search for autocomplete: uses the complete catalog index in memory (0ms, typo-tolerant),
 * falling back to compact relevance-ranked backend search with AbortSignal cancellation.
 */
export async function searchBooksFast(
  query: string,
  { limit = 6, signal }: { limit?: number; signal?: AbortSignal } = {}
) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];

  // 1. Complete catalog index in memory (0ms, searches 100% of books + typo tolerant)
  const syncHits = searchBooksInstantSync(trimmed, limit);
  if (syncHits !== null) {
    return syncHits;
  }

  // Trigger background index warm for subsequent keystrokes
  prefetchBooksCatalog();

  // 2. Check exact search cache
  const searchCacheKey = `fastsearch:${trimmed.toLowerCase()}:${limit}`;
  const cachedSearch = booksCache.get(searchCacheKey);
  if (cachedSearch && Date.now() - cachedSearch.timestamp < CACHE_TTL_MS) {
    return cachedSearch.data;
  }

  // 3. Fast compact network query with AbortSignal
  const url = `${API_BASE_URL}/books?search=${encodeURIComponent(trimmed)}&limit=${limit}&compact=true`;
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok) return [];
  const data = await res.json();
  const books = Array.isArray(data?.books)
    ? data.books.map(sanitizeBackendBook).filter((b) => b && b.price > 0)
    : [];
  booksCache.set(searchCacheKey, { data: books, timestamp: Date.now() });
  return books;
}

/**
 * Fetch a single book by ID from backend with 0ms fast lookup
 */
export async function getBookById(id) {
  const cacheKey = `single_${id}`;
  const now = Date.now();

  // 0. Check SSR-embedded payload first for instant hydration
  const ssrBook = getSsrBookData(id);
  if (ssrBook) {
    const entry = { data: ssrBook, timestamp: now };
    booksCache.set(cacheKey, entry);
    setStorage(cacheKey, entry);
    return ssrBook;
  }

  // 1. Check memory cache
  let cached = booksCache.get(cacheKey);
  if (!cached) {
    cached = getStorage(cacheKey);
    if (cached) booksCache.set(cacheKey, cached);
  }

  if (cached && now - cached.timestamp < STALE_TTL_MS) {
    return cached.data;
  }

  // 2. Quick search across any active cached lists (match by id OR slug)
  const targetLower = String(id || '').toLowerCase();
  for (const [, val] of booksCache.entries()) {
    if (val?.data?.books && Array.isArray(val.data.books)) {
      const found = val.data.books.find(
        (b) =>
          b.id === id ||
          String(b.id) === String(id) ||
          (b.slug && String(b.slug).toLowerCase() === targetLower)
      );
      if (found) {
        const entry = { data: found, timestamp: now };
        booksCache.set(cacheKey, entry);
        setStorage(cacheKey, entry);
        return found;
      }
    }
  }

  // 3. Deduplicate single book request
  if (pendingRequests.has(cacheKey)) {
    return pendingRequests.get(cacheKey);
  }

  const reqPromise = (async () => {
    let lastError = null;
    let confirmedNotFound = false;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`${API_BASE_URL}/books/${encodeURIComponent(id)}`);
        if (res.ok) {
          const data = await res.json();
          const entry = { data, timestamp: Date.now() };
          booksCache.set(cacheKey, entry);
          setStorage(cacheKey, entry);
          return data;
        }
        if (res.status === 404) {
          confirmedNotFound = true;
          break;
        }
        lastError = new Error(`Book fetch returned HTTP ${res.status}`);
      } catch (err) {
        lastError = err;
        console.warn(`Book fetch attempt ${attempt + 1} failed for ${id}:`, err.message);
      }

      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }

    const fallback = DEFAULT_BOOKS.find(b =>
      b.id === id ||
      String(b.id) === String(id) ||
      b.title.toLowerCase().replace(/[^a-z0-9]/g, '') === String(id).toLowerCase().replace(/[^a-z0-9]/g, '')
    );
    if (fallback) {
      const entry = { data: fallback, timestamp: Date.now() };
      booksCache.set(cacheKey, entry);
      setStorage(cacheKey, entry);
      return fallback;
    }

    // Only return null on a confirmed 404; throw on transient network/5xx errors
    // so BookDetails does not falsely render a 404 noindex page.
    if (!confirmedNotFound && lastError) {
      const transientErr: BooksApiError = new Error(lastError.message || 'Temporary error loading book');
      transientErr.isTransient = true;
      throw transientErr;
    }

    return null;
  })().finally(() => pendingRequests.delete(cacheKey));

  pendingRequests.set(cacheKey, reqPromise);
  return reqPromise;
}

/**
 * Get ALL books including unpublished drafts (Admin)
 */
export async function getAdminBooks(token) {
  const res = await fetch(`${API_BASE_URL}/books/admin/all`, {
    headers: {
      ...authHeader(token)
    }
  });
  if (!res.ok) {
    throw new Error('Failed to fetch admin catalog');
  }
  return res.json();
}

/**
 * Preview customer-behavior auto price & discount for a book (Admin)
 */
export async function previewBookPricing(bookData, token) {
  const res = await fetch(`${API_BASE_URL}/books/pricing-preview`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    },
    body: JSON.stringify(bookData)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to preview automatic pricing');
  }
  return res.json();
}

/**
 * Create Book (Admin / Publisher)
 */
export async function createBook(bookData, token) {
  clearBooksCache();
  const res = await fetch(`${API_BASE_URL}/books`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    },
    body: JSON.stringify(bookData)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const errorObj: BooksApiError = new Error(err.error || 'Failed to create book');
    errorObj.status = res.status;
    errorObj.code = err.code;
    throw errorObj;
  }
  return res.json();
}

/**
 * Update Book (Admin)
 */
export async function updateBook(id, bookData, token) {
  clearBooksCache();
  const res = await fetch(`${API_BASE_URL}/books/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    },
    body: JSON.stringify(bookData)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const errorObj: BooksApiError = new Error(err.error || 'Failed to update book');
    errorObj.status = res.status;
    errorObj.code = err.code;
    throw errorObj;
  }
  return res.json();
}

/**
 * Delete Book (Admin)
 */
export async function deleteBook(id, token) {
  clearBooksCache();
  const res = await fetch(`${API_BASE_URL}/books/${id}`, {
    method: 'DELETE',
    headers: {
      ...authHeader(token)
    }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to delete book');
  }
  return res.json();
}

/**
 * Toggle Book Featured Status (Admin)
 */
export async function toggleBookFeatured(id, featured, token) {
  clearBooksCache();
  const res = await fetch(`${API_BASE_URL}/books/${id}/featured`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    },
    body: JSON.stringify({ featured })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to toggle featured status');
  }
  return res.json();
}

/**
 * Toggle Book Bestseller Status (Admin)
 */
export async function toggleBookBestseller(id, bestseller, token) {
  clearBooksCache();
  const res = await fetch(`${API_BASE_URL}/books/${id}/bestseller`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    },
    body: JSON.stringify({ bestseller })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to toggle bestseller status');
  }
  return res.json();
}

/**
 * Record a reader click / view on a book
 */
export async function recordBookClick(bookId) {
  try {
    let visitorId = localStorage.getItem('elibrary_visitor_id');
    fetch(`${API_BASE_URL}/books/${bookId}/click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId })
    }).catch(() => {});
  } catch {
    // Non-blocking
  }
}

/**
 * Get author details and all books written by this author
 */
export async function getAuthorByName(authorName) {
  if (!authorName) return null;
  const res = await fetch(`${API_BASE_URL}/books/author/${encodeURIComponent(authorName.trim())}`);
  if (!res.ok) {
    throw new Error('Failed to fetch author details');
  }
  return res.json();
}

