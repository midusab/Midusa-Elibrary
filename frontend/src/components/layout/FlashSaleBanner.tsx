import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Flame, Clock, ArrowRight } from 'lucide-react';
import { useFlashSale } from '../../context/FlashSaleContext';
import { recordBookClick } from '../../services/api';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';

export default function FlashSaleBanner({ books = [] }) {
  const { isLive, flashSale, countdown, isBookInFlashSale } = useFlashSale();

  if (!isLive || !flashSale) return null;

  const saleBooks =
    Array.isArray(flashSale.books) && flashSale.books.length > 0
      ? flashSale.books
      : books.filter((b) => isBookInFlashSale(b.id));

  const buildTrackItems = (items) => {
    if (items.length === 0) return [];
    const minTrackCount = 8;
    const repeated = [];
    while (repeated.length < minTrackCount) {
      repeated.push(...items);
    }
    return [...repeated, ...repeated];
  };

  const useMarquee = saleBooks.length >= 3;
  const marqueeBooks = useMarquee ? buildTrackItems(saleBooks) : [];
  const marqueeDuration = Math.max(24, saleBooks.length * 5);

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
      className="relative overflow-hidden rounded-3xl border border-[#dadce0] bg-[#f8f9fa] text-[#202124] p-5 sm:p-7"
    >
      {/* Header: Campaign Info + Clean Material 3 Countdown */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#e8eaed]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#dc2626]/10 text-[#dc2626] text-xs font-semibold">
              <Flame className="w-3.5 h-3.5 fill-[#dc2626]" />
              <span>Limited-time offer</span>
            </span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#16a34a]/12 text-[#16a34a] text-xs font-semibold">
              {flashSale.discountPercent}% off
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#202124] font-display">
            {flashSale.title || 'Flash Sale'}
          </h2>

          {flashSale.description && (
            <p className="text-xs sm:text-sm text-[#5f6368] max-w-xl leading-relaxed">
              {flashSale.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
          <div className="flex items-center gap-2 bg-white px-3.5 py-2 rounded-2xl border border-[#dadce0]">
            <Clock className="w-4 h-4 text-[#1E90FF] flex-shrink-0" />
            <div className="flex items-center gap-1 font-mono text-xs sm:text-sm font-semibold text-[#202124] tabular-nums">
              <span className="px-1.5 py-0.5 rounded bg-[#f1f3f4]">{countdown.hours}h</span>
              <span className="text-[#64748b]">:</span>
              <span className="px-1.5 py-0.5 rounded bg-[#f1f3f4]">{countdown.minutes}m</span>
              <span className="text-[#64748b]">:</span>
              <span className="px-1.5 py-0.5 rounded bg-[#dc2626]/10 text-[#dc2626]">
                {countdown.seconds}s
              </span>
            </div>
          </div>

          <Link
            to="/library"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs sm:text-sm font-medium transition-colors"
          >
            <span>Explore deals</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Clean Cover Showcase */}
      {saleBooks.length > 0 ? (
        useMarquee ? (
          <div
            className="relative mt-5 overflow-hidden py-1"
            style={{
              maskImage: 'linear-gradient(to right, transparent, black 5%, black 95%, transparent)',
              WebkitMaskImage: 'linear-gradient(to right, transparent, black 5%, black 95%, transparent)',
            }}
          >
            <div
              className="animate-flash-marquee gap-4 items-center"
              style={{ animationDuration: `${marqueeDuration}s` }}
            >
              {marqueeBooks.map((book, idx) => (
                <Link
                  key={`${book.id}-${idx}`}
                  to={getBookPath(book)}
                  onClick={() => book.id && recordBookClick(book.id)}
                  aria-label={`${book.title} by ${book.author}`}
                  title={`${book.title} — ${flashSale.discountPercent}% off`}
                  className="group relative flex-shrink-0 w-28 sm:w-32 aspect-[3/4] rounded-xl overflow-hidden border border-[#dadce0] bg-white shadow-xs hover:shadow-md transition-all duration-200 hover:-translate-y-1"
                >
                  <img
                    src={resolveCoverUrl(book.coverImage)}
                    alt={`${book.title} by ${book.author} eBook cover`}
                    width="128"
                    height="170"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_BOOK_COVER;
                    }}
                    className="w-full h-full object-cover"
                  />
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-5 flex items-center justify-center gap-4 sm:gap-6 flex-wrap">
            {saleBooks.map((book) => (
              <Link
                key={book.id}
                to={getBookPath(book)}
                onClick={() => book.id && recordBookClick(book.id)}
                aria-label={`${book.title} by ${book.author}`}
                title={`${book.title} — ${flashSale.discountPercent}% off`}
                className="group block w-28 sm:w-36 aspect-[3/4] rounded-xl overflow-hidden border border-[#dadce0] bg-white shadow-xs hover:shadow-md transition-all duration-200 hover:-translate-y-1"
              >
                <img
                  src={resolveCoverUrl(book.coverImage)}
                  alt={`${book.title} by ${book.author} eBook cover`}
                  width="144"
                  height="192"
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_BOOK_COVER;
                  }}
                  className="w-full h-full object-cover"
                />
              </Link>
            ))}
          </div>
        )
      ) : (
        <p className="mt-4 text-xs sm:text-sm text-[#5f6368]">
          {flashSale.discountPercent}% discount applies automatically on qualifying titles at checkout.
        </p>
      )}
    </motion.section>
  );
}
