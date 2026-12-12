import type { Book } from '../types';

/**
 * Normalize text for search: lowercase, strip diacritics & punctuation, collapse whitespace.
 */
export function normalizeSearchText(text?: string | null): string {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fast Damerau/Levenshtein-like check for <= 1 edit distance (typo tolerance)
 * for tokens of length >= 4.
 */
function isWithinOneEdit(a: string, b: string): boolean {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > 1) return false;
  if (a === b) return true;

  // Adjacent transposition (e.g. "alchemsit" vs "alchemist")
  if (lenA === lenB) {
    let diffs = 0;
    for (let i = 0; i < lenA; i++) {
      if (a[i] !== b[i]) {
        if (i + 1 < lenA && a[i] === b[i + 1] && a[i + 1] === b[i]) {
          diffs++;
          i++;
        } else {
          diffs++;
        }
        if (diffs > 1) return false;
      }
    }
    return diffs <= 1;
  }

  // Single insertion or deletion
  const shorter = lenA < lenB ? a : b;
  const longer = lenA < lenB ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i++;
      j++;
    } else if (!skipped) {
      skipped = true;
      j++;
    } else {
      return false;
    }
  }
  return true;
}

function tokenMatchesWords(token: string, words: string[], fullText: string): number {
  if (fullText.includes(token)) {
    // Prefix of any word gets a stronger score than mid-word match
    for (const w of words) {
      if (w.startsWith(token)) return 3;
    }
    return 2;
  }
  // Typo tolerance for tokens of 4+ characters
  if (token.length >= 4) {
    for (const w of words) {
      if (w.length >= 4 && Math.abs(w.length - token.length) <= 1 && isWithinOneEdit(token, w)) {
        return 1;
      }
      // Prefix typo tolerance (e.g. "pscholog" matching "psychology")
      if (w.length > token.length && isWithinOneEdit(token, w.slice(0, token.length))) {
        return 1;
      }
    }
  }
  return 0;
}

/**
 * Score a book against a query. Returns 0 if no match; higher score = better relevance.
 */
export function scoreBookMatch(book: Book, rawQuery: string): number {
  if (!book) return 0;
  const q = normalizeSearchText(rawQuery);
  if (!q) return 0;

  const tokens = q.split(' ').filter(Boolean);
  if (tokens.length === 0) return 0;

  const title = normalizeSearchText(book.title);
  const author = normalizeSearchText(book.author);
  const category = normalizeSearchText(book.category);
  const combined = `${title} ${author} ${category}`.trim();
  const titleWords = title ? title.split(' ') : [];
  const allWords = combined ? combined.split(' ') : [];

  let tokenScoreSum = 0;
  for (const token of tokens) {
    const matchStrength = tokenMatchesWords(token, allWords, combined);
    if (matchStrength === 0) return 0;
    tokenScoreSum += matchStrength;
  }

  let score = tokenScoreSum * 12;

  // Strong exact & prefix boosts
  const strippedTitle = title.replace(/^(the|a|an)\s+/, '');
  const strippedQuery = q.replace(/^(the|a|an)\s+/, '');

  if (title === q || strippedTitle === strippedQuery) score += 200;
  else if (title.startsWith(q) || (strippedQuery && strippedTitle.startsWith(strippedQuery))) score += 130;
  else if (title.includes(q)) score += 80;

  // Title word prefix boost
  for (const token of tokens) {
    if (titleWords.some((w) => w.startsWith(token))) score += 20;
  }

  if (author.startsWith(q)) score += 55;
  else if (author.includes(q)) score += 30;

  if (category.includes(q)) score += 20;

  if (book.bestseller) score += 6;
  if (book.featured) score += 3;
  if (book.clicks && book.clicks > 0) score += Math.min(5, Math.log10(book.clicks + 1) * 2);

  return score;
}

/**
 * Search and rank a catalog of books with multi-token & typo-tolerant matching.
 */
export function searchAndRankBooks(books: Book[], query: string, limit?: number): Book[] {
  if (!Array.isArray(books) || books.length === 0) return [];
  const q = normalizeSearchText(query);
  if (!q) return limit ? books.slice(0, limit) : books;

  const scored: Array<{ book: Book; score: number }> = [];
  for (const book of books) {
    const score = scoreBookMatch(book, q);
    if (score > 0) {
      scored.push({ book, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const ranked = scored.map((s) => s.book);
  return typeof limit === 'number' ? ranked.slice(0, limit) : ranked;
}

/**
 * Split text into segments marking which parts match the query tokens (for bold highlighting).
 */
export function getHighlightSegments(
  text: string,
  query: string
): Array<{ text: string; match: boolean }> {
  if (!text) return [];
  const tokens = normalizeSearchText(query)
    .split(' ')
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return [{ text, match: false }];

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex).filter(Boolean);
  return parts.map((part) => ({
    text: part,
    match: tokens.some((t) => part.toLowerCase() === t),
  }));
}
