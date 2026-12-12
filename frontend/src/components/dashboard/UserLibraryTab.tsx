import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  BookOpen,
  Search,
  X,
  ArrowRight,
  FileText,
  Sparkles,
} from 'lucide-react';
import { resolveCoverUrl, buildCoverSrcSet, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';

export default function UserLibraryTab({
  isLoadingOrders,
  purchasedBooks = [],
  onReadNow,
}: any) {
  const [query, setQuery] = useState('');

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return purchasedBooks;
    return purchasedBooks.filter(
      (b: any) =>
        String(b.title || '').toLowerCase().includes(q) ||
        String(b.author || '').toLowerCase().includes(q)
    );
  }, [purchasedBooks, query]);

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* ── Bookshelf Toolbar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-[#e2e8f0] rounded-2xl p-4 shadow-xs">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#202124] font-display">
            My Digital Library
          </h2>
          <p className="text-xs text-[#64748b]">
            {purchasedBooks.length === 0
              ? 'Your unlocked eBooks will stay saved here forever'
              : `${purchasedBooks.length} ${purchasedBooks.length === 1 ? 'eBook' : 'eBooks'} ready to read or download anytime`}
          </p>
        </div>

        {purchasedBooks.length > 0 && (
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#94a3b8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your books..."
              className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-[#f8f9fa] border border-[#dadce0] rounded-full focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20 focus:border-[#1E90FF] transition-all"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#64748b] hover:bg-[#e8eaed] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Bookshelf States ── */}
      {isLoadingOrders ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 sm:gap-5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden animate-pulse"
            >
              <div className="aspect-[3/4] bg-slate-200" />
              <div className="p-3.5 space-y-2">
                <div className="h-4 bg-slate-200 rounded w-4/5" />
                <div className="h-3 bg-slate-200 rounded w-1/2" />
                <div className="h-9 bg-slate-200 rounded-full mt-3" />
              </div>
            </div>
          ))}
        </div>
      ) : purchasedBooks.length === 0 ? (
        <div className="bg-white border border-[#e2e8f0] rounded-3xl p-10 sm:p-14 text-center shadow-xs">
          <div className="w-16 h-16 rounded-3xl bg-[#E8F3FF] text-[#1E90FF] flex items-center justify-center mx-auto mb-4">
            <BookOpen className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-[#202124] font-display mb-1.5">
            Your bookshelf is empty
          </h3>
          <p className="text-xs sm:text-sm text-[#64748b] max-w-sm mx-auto mb-6 leading-relaxed">
            Any eBook you purchase unlocks immediately as a downloadable PDF and stays synced to your account.
          </p>
          <Link
            to="/library"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            <span>Explore eBooks</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : filteredBooks.length === 0 ? (
        <div className="bg-white border border-[#e2e8f0] rounded-3xl p-10 text-center">
          <p className="text-sm font-semibold text-[#202124]">
            No books matching &ldquo;{query}&rdquo;
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="mt-3 px-4 py-2 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-xs font-semibold text-[#202124] cursor-pointer"
          >
            Show all {purchasedBooks.length} books
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
          {filteredBooks.map((book: any) => (
            <div
              key={book.id}
              className="group bg-white border border-[#e2e8f0] hover:border-[#cbd5e1] rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all duration-200 flex flex-col"
            >
              {/* Crisp Full Cover Frame */}
              <div className="relative aspect-[3/4] bg-[#f8f9fa] overflow-hidden">
                <img
                  src={resolveCoverUrl(book.coverImage, 600)}
                  srcSet={buildCoverSrcSet(book.coverImage, [360, 600, 800])}
                  sizes="(max-width: 640px) 46vw, 240px"
                  alt={book.title}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_BOOK_COVER;
                  }}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/70 backdrop-blur-md text-white text-[10px] font-semibold">
                  <FileText className="w-3 h-3 text-[#60a5fa]" />
                  PDF Ready
                </span>
              </div>

              {/* Metadata & Read / Download Actions */}
              <div className="p-3.5 flex flex-col flex-1">
                <h3 className="text-xs sm:text-sm font-bold text-[#202124] line-clamp-2 leading-snug font-display">
                  {book.title}
                </h3>
                <p className="text-[11px] sm:text-xs text-[#64748b] truncate mt-0.5">
                  {book.author}
                </p>

                <div className="mt-auto pt-3.5 flex items-center gap-2">
                  {book.pdfUrl ? (
                    <>
                      <a
                        href={book.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onReadNow?.(book)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Read</span>
                      </a>
                      <a
                        href={book.pdfUrl}
                        download={`${book.title}.pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Download ${book.title} PDF`}
                        title="Download PDF"
                        className="w-9 h-9 rounded-full border border-[#dadce0] bg-[#f8f9fa] hover:bg-[#e8eaed] text-[#202124] inline-flex items-center justify-center transition-colors flex-shrink-0 cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    </>
                  ) : (
                    <span className="text-[11px] text-[#94a3b8] italic">
                      Preparing PDF...
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
