import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Flame,
  Clock,
  ArrowRight,
  Sparkles
} from 'lucide-react';
import { useFlashSale } from '../../context/FlashSaleContext';
import { recordBookClick } from '../../services/api';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';

export default function FlashSaleBanner({ books = [] }) {
  const { isLive, flashSale, countdown, isBookInFlashSale } = useFlashSale();

  if (!isLive || !flashSale) return null;

  // Use books attached directly to flashSale if available; otherwise filter provided books
  const saleBooks = (Array.isArray(flashSale.books) && flashSale.books.length > 0)
    ? flashSale.books
    : books.filter((b) => isBookInFlashSale(b.id));

  // Build seamless half-track for infinite marquee when 3+ books exist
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
  const marqueeDuration = Math.max(22, saleBooks.length * 5);

  return (
    <motion.section
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="relative overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-br from-[#0b1120] via-[#260b16] to-[#0f172a] text-white p-5 sm:p-7 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.55)]"
    >
      {/* Top specular highlight line */}
      <div
        className="absolute inset-x-0 top-0 h-px pointer-events-none"
        style={{
          background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.55) 30%, rgba(255,255,255,0.55) 70%, transparent)'
        }}
      />

      {/* Ambient luminous gradient orbs */}
      <div
        className="absolute -right-20 -top-24 w-72 h-72 rounded-full blur-3xl pointer-events-none opacity-60"
        style={{ background: 'radial-gradient(circle, rgba(244,0,9,0.32) 0%, transparent 70%)' }}
      />
      <div
        className="absolute -left-20 -bottom-24 w-72 h-72 rounded-full blur-3xl pointer-events-none opacity-55"
        style={{ background: 'radial-gradient(circle, rgba(30,144,255,0.28) 0%, transparent 70%)' }}
      />
      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-40 rounded-full blur-3xl pointer-events-none opacity-35"
        style={{ background: 'radial-gradient(circle, rgba(251,191,36,0.22) 0%, transparent 75%)' }}
      />

      {/* ── Header: Campaign Info + Frosted Glass Countdown ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-white/10 relative z-10">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/12 backdrop-blur-md border border-white/20 text-white text-[11px] font-bold uppercase tracking-wider shadow-xs">
              <Flame className="w-3.5 h-3.5 text-[#F40009] fill-[#F40009] animate-pulse" />
              <span>Flash Sale</span>
            </span>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#F40009] to-rose-500 text-white text-[11px] font-black tracking-wide shadow-sm">
              <Sparkles className="w-3 h-3 text-amber-200" />
              <span>{flashSale.discountPercent}% OFF</span>
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
            {flashSale.title || 'Flash Sale Event'}
          </h2>

          {flashSale.description && (
            <p className="text-xs sm:text-sm text-slate-300/90 max-w-xl leading-relaxed">
              {flashSale.description}
            </p>
          )}
        </div>

        {/* ── Countdown Clock & Shop Link ── */}
        <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
          <div className="flex items-center gap-2.5 bg-white/8 backdrop-blur-xl px-4 py-2.5 rounded-xl border border-white/15 shadow-inner">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300/95 mr-0.5">
              <Clock className="w-4 h-4" />
              <span className="hidden sm:inline">Ends in</span>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-center">
              <div className="flex flex-col items-center">
                <span className="w-9 h-8 bg-white/95 text-slate-900 font-black text-sm sm:text-base rounded-lg flex items-center justify-center shadow-sm tabular-nums">
                  {countdown.hours}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-slate-400 mt-1">Hrs</span>
              </div>

              <span className="font-bold text-white/50 pb-3.5">:</span>

              <div className="flex flex-col items-center">
                <span className="w-9 h-8 bg-white/95 text-slate-900 font-black text-sm sm:text-base rounded-lg flex items-center justify-center shadow-sm tabular-nums">
                  {countdown.minutes}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-slate-400 mt-1">Min</span>
              </div>

              <span className="font-bold text-white/50 pb-3.5">:</span>

              <div className="flex flex-col items-center">
                <span className="w-9 h-8 bg-[#F40009] text-white font-black text-sm sm:text-base rounded-lg flex items-center justify-center shadow-sm tabular-nums">
                  {countdown.seconds}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-slate-400 mt-1">Sec</span>
              </div>
            </div>
          </div>

          <Link
            to="/library"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-bold backdrop-blur-md transition-all active:scale-95"
          >
            <span>Explore Deals</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* ── Auto-Animated Book Cover Imagery Showcase (No Add-to-Cart Button) ── */}
      {saleBooks.length > 0 ? (
        useMarquee ? (
          <div
            className="relative mt-6 group/marquee overflow-hidden py-2 z-10"
            style={{
              maskImage: 'linear-gradient(to right, transparent, black 6%, black 94%, transparent)',
              WebkitMaskImage: 'linear-gradient(to right, transparent, black 6%, black 94%, transparent)'
            }}
          >
            <div
              className="animate-flash-marquee gap-4 sm:gap-5 items-center"
              style={{ animationDuration: `${marqueeDuration}s` }}
            >
              {marqueeBooks.map((book, idx) => (
                <Link
                  key={`${book.id}-${idx}`}
                  to={getBookPath(book)}
                  onClick={() => book.id && recordBookClick(book.id)}
                  aria-label={`${book.title} by ${book.author}`}
                  title={`${book.title} — ${flashSale.discountPercent}% OFF`}
                  className="group relative flex-shrink-0 w-28 sm:w-36 md:w-40 aspect-[3/4] rounded-xl overflow-hidden ring-1 ring-white/20 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.8)] transition-all duration-300 hover:scale-105 hover:-translate-y-1.5 hover:ring-white/60 animate-float-gentle"
                  style={{ animationDelay: `${(idx % 5) * 0.45}s` }}
                >
                  <img
                    src={resolveCoverUrl(book.coverImage)}
                    alt={`${book.title} by ${book.author} eBook cover`}
                    width="160"
                    height="213"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_BOOK_COVER;
                    }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-white/10 pointer-events-none" />
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <div className="relative mt-6 py-2 flex items-center justify-center gap-5 sm:gap-7 flex-wrap z-10">
            {saleBooks.map((book, idx) => (
              <motion.div
                key={book.id}
                animate={{ y: [0, -7, 0] }}
                transition={{
                  duration: 3.6,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay: idx * 0.6
                }}
              >
                <Link
                  to={getBookPath(book)}
                  onClick={() => book.id && recordBookClick(book.id)}
                  aria-label={`${book.title} by ${book.author}`}
                  title={`${book.title} — ${flashSale.discountPercent}% OFF`}
                  className="group relative block w-32 sm:w-40 md:w-44 aspect-[3/4] rounded-xl overflow-hidden ring-1 ring-white/25 shadow-[0_20px_45px_-12px_rgba(0,0,0,0.85)] transition-all duration-300 hover:scale-105 hover:ring-white/60"
                >
                  <img
                    src={resolveCoverUrl(book.coverImage)}
                    alt={`${book.title} by ${book.author} eBook cover`}
                    width="176"
                    height="235"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_BOOK_COVER;
                    }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-white/10 pointer-events-none" />
                </Link>
              </motion.div>
            ))}
          </div>
        )
      ) : (
        <div className="mt-4 pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-slate-300 relative z-10">
          <p>
            Flash Sale is active store-wide — {flashSale.discountPercent}% discount applies automatically on qualifying titles at checkout.
          </p>
        </div>
      )}
    </motion.section>
  );
}
