import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Info,
  ShoppingCart,
  Star,
  Check,
  Plus,
  Flame,
  Sparkles,
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { useWishlist } from '../../context/WishlistContext';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';
import { HeroCarouselSkeleton } from '../ui/LoadingSkeleton';
import { useToast } from '../../context/ToastContext';
import type { Book } from '../../types';

const AUTOPLAY_MS = 6500;

function getSynopsis(text?: string | null, maxLen = 175): string {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) {
    return 'Instant high-definition PDF edition delivered straight to your library the moment you check out.';
  }
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).replace(/[.,;:!?-]+$/, '')}…`;
}

export interface HeroCarouselProps {
  books?: Book[];
  loading?: boolean;
  onAddToCart?: (book: Book) => void;
}

export default function HeroCarousel({
  books = [],
  loading = false,
  onAddToCart,
}: HeroCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const navigate = useNavigate();
  const { success } = useToast();
  const { formatPrice } = useCurrency();
  const { isInWishlist, toggleWishlist } = useWishlist();

  const carouselBooks = books.slice(0, 6);
  const total = carouselBooks.length;

  const goToSlide = useCallback(
    (nextIdx: number) => {
      if (total <= 1) return;
      setCurrentIndex((nextIdx + total) % total);
    },
    [total]
  );

  const nextSlide = useCallback(() => {
    if (total <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % total);
  }, [total]);

  const prevSlide = useCallback(() => {
    if (total <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + total) % total);
  }, [total]);

  useEffect(() => {
    if (total <= 1 || isPaused) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % total);
    }, AUTOPLAY_MS);
    return () => clearInterval(interval);
  }, [currentIndex, isPaused, total]);

  const handleQuickAdd = (e: MouseEvent<HTMLButtonElement>, book: Book) => {
    e.preventDefault();
    e.stopPropagation();
    if (onAddToCart) onAddToCart(book);
    setAddedIds((prev) => ({ ...prev, [book.id]: true }));
    success('Added to cart', {
      label: 'View cart',
      onClick: () => navigate('/cart'),
    });
    setTimeout(() => {
      setAddedIds((prev) => ({ ...prev, [book.id]: false }));
    }, 1800);
  };

  const handleToggleList = (e: MouseEvent<HTMLButtonElement>, book: Book) => {
    e.preventDefault();
    e.stopPropagation();
    const alreadySaved = isInWishlist(book.id);
    toggleWishlist(book);
    success(alreadySaved ? 'Removed from My List' : 'Saved to My List');
  };

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
    setIsPaused(true);
  };

  const handleTouchEnd = (e: TouchEvent<HTMLElement>) => {
    setIsPaused(false);
    if (
      touchStartXRef.current === null ||
      touchStartYRef.current === null ||
      !e.changedTouches.length
    ) {
      return;
    }
    const dx = e.changedTouches[0].clientX - touchStartXRef.current;
    const dy = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) nextSlide();
      else prevSlide();
    }
  };

  if (loading) {
    return <HeroCarouselSkeleton />;
  }

  if (total === 0) {
    return null;
  }

  const currentBook = carouselBooks[currentIndex] || carouselBooks[0];
  const savedInList = isInWishlist(currentBook.id);
  const isDiscounted =
    (currentBook.discountPercent ?? 0) > 0 ||
    (currentBook.originalPrice ?? 0) > currentBook.price;
  const ratingValue = Number(currentBook.rating || 4.9).toFixed(1);

  return (
    <section
      aria-label="Featured eBooks Spotlight"
      className="relative w-full bg-[#090b10] text-white overflow-hidden select-none group/hero"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* ── Full-Bleed Cinematic Backdrop Layer ── */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
        <AnimatePresence mode="sync">
          <motion.div
            key={`backdrop-${currentBook.id}`}
            initial={{ opacity: 0, scale: 1.12 }}
            animate={{ opacity: 1, scale: 1.04 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0"
          >
            <img
              src={resolveCoverUrl(currentBook.coverImage, 960)}
              alt=""
              aria-hidden="true"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = DEFAULT_BOOK_COVER;
              }}
              className="w-full h-full object-cover object-center blur-xl sm:blur-2xl saturate-150 opacity-55 scale-110"
            />
          </motion.div>
        </AnimatePresence>

        {/* Subtle Brand Ambient Spotlight Glow */}
        <div
          aria-hidden="true"
          className="absolute -top-24 right-1/4 w-[480px] h-[480px] rounded-full opacity-25 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(30,144,255,0.55) 0%, rgba(16,99,176,0.18) 50%, transparent 75%)',
          }}
        />

        {/* Cinema Multi-Stop Directional Vignettes for Crisp Text Legibility */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#090b10] via-[#090b10]/85 to-[#090b10]/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090b10] via-[#090b10]/35 to-[#090b10]/55" />
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#090b10] to-transparent" />
      </div>

      {/* ── Edge Hover Prev / Next Arrows (Desktop Movie-App Pattern) ── */}
      {total > 1 && (
        <>
          <button
            type="button"
            onClick={prevSlide}
            aria-label="Previous featured title"
            className="hidden lg:flex absolute left-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full bg-black/45 hover:bg-black/75 border border-white/15 text-white/90 hover:text-white backdrop-blur-md items-center justify-center opacity-0 group-hover/hero:opacity-100 transition-all duration-200 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={nextSlide}
            aria-label="Next featured title"
            className="hidden lg:flex absolute right-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full bg-black/45 hover:bg-black/75 border border-white/15 text-white/90 hover:text-white backdrop-blur-md items-center justify-center opacity-0 group-hover/hero:opacity-100 transition-all duration-200 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* ── Main Cinema Stage Content ── */}
      <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-14 pt-7 sm:pt-12 lg:pt-14 pb-6 sm:pb-8 min-h-[450px] sm:min-h-[530px] lg:min-h-[580px] flex flex-col justify-between gap-7 sm:gap-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-center my-auto">
          {/* LEFT: Cinematic Title, Metadata, Synopsis & Action Buttons */}
          <div className="md:col-span-7 lg:col-span-7 flex flex-col items-start text-left">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentBook.id}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                className="w-full space-y-3.5 sm:space-y-4"
              >
                {/* Pre-header Spotlight & Metadata Row */}
                <div className="flex items-center flex-wrap gap-2 text-xs font-medium">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1E90FF] text-white font-bold tracking-wide uppercase text-[10px] sm:text-[11px] shadow-[0_0_20px_rgba(30,144,255,0.45)]">
                    {currentBook.bestseller ? (
                      <>
                        <Flame className="w-3.5 h-3.5 fill-white" />
                        <span>Trending #{currentIndex + 1}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Spotlight #{currentIndex + 1}</span>
                      </>
                    )}
                  </span>

                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-amber-300 font-semibold backdrop-blur-sm">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    <span>{ratingValue}</span>
                  </span>

                  <span className="px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-white/90 text-[10px] sm:text-[11px] font-bold tracking-wider uppercase backdrop-blur-sm">
                    PDF HD
                  </span>

                  {currentBook.category && (
                    <span className="text-slate-300 text-xs sm:text-sm font-medium flex items-center gap-1.5">
                      <span className="text-white/35">•</span>
                      <span>{currentBook.category}</span>
                    </span>
                  )}
                </div>

                {/* Bold Movie-Style Hero Title */}
                <h2 className="text-3xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight text-white leading-[1.08] line-clamp-2 drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)] font-display">
                  {currentBook.title}
                </h2>

                {/* Author + Pricing Strip */}
                <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5 text-sm sm:text-base">
                  <span className="text-slate-300 font-medium">
                    By <span className="text-white font-semibold">{currentBook.author}</span>
                  </span>

                  <span className="text-white/30">•</span>

                  <div className="flex items-baseline gap-2">
                    <span className="text-lg sm:text-xl font-bold text-white font-display">
                      {formatPrice(currentBook.price)}
                    </span>
                    {isDiscounted && (currentBook.originalPrice ?? 0) > currentBook.price && (
                      <span className="text-xs sm:text-sm text-slate-400 line-through">
                        {formatPrice(currentBook.originalPrice)}
                      </span>
                    )}
                    {(currentBook.discountPercent ?? 0) > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-[#F40009] text-white text-[11px] font-bold">
                        -{currentBook.discountPercent}%
                      </span>
                    )}
                  </div>
                </div>

                {/* Synopsis */}
                <p className="text-slate-300/90 text-xs sm:text-sm lg:text-[15px] leading-relaxed max-w-xl line-clamp-3">
                  {getSynopsis(currentBook.description, 175)}
                </p>

                {/* Movie-App Action Buttons */}
                <div className="flex items-center flex-wrap gap-2.5 sm:gap-3 pt-1.5">
                  <button
                    type="button"
                    onClick={(e) => handleQuickAdd(e, currentBook)}
                    className={`inline-flex items-center justify-center gap-2 px-5 sm:px-7 min-h-[46px] rounded-xl text-sm font-bold transition-all cursor-pointer active:scale-[0.98] ${
                      addedIds[currentBook.id]
                        ? 'bg-[#16a34a] text-white shadow-[0_8px_24px_rgba(22,163,74,0.4)]'
                        : 'bg-white hover:bg-slate-100 text-[#090b10] shadow-[0_10px_30px_rgba(255,255,255,0.18)]'
                    }`}
                  >
                    {addedIds[currentBook.id] ? (
                      <>
                        <Check className="w-4 h-4 stroke-[2.75]" />
                        <span>Added to Cart</span>
                      </>
                    ) : (
                      <>
                        <ShoppingCart className="w-4 h-4 stroke-[2.25]" />
                        <span>Buy Now · {formatPrice(currentBook.price)}</span>
                      </>
                    )}
                  </button>

                  <Link
                    to={getBookPath(currentBook)}
                    className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 min-h-[46px] rounded-xl bg-white/12 hover:bg-white/20 text-white text-sm font-semibold backdrop-blur-md border border-white/15 transition-all cursor-pointer"
                  >
                    <Info className="w-4 h-4" />
                    <span>More Info</span>
                  </Link>

                  <button
                    type="button"
                    onClick={(e) => handleToggleList(e, currentBook)}
                    aria-label={savedInList ? 'Remove from My List' : 'Add to My List'}
                    title={savedInList ? 'Saved in My List' : 'Add to My List'}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3.5 sm:px-4 rounded-xl border backdrop-blur-md text-sm font-semibold transition-all cursor-pointer ${
                      savedInList
                        ? 'bg-[#1E90FF]/25 border-[#1E90FF]/60 text-white'
                        : 'bg-white/10 hover:bg-white/20 border-white/15 text-white/90'
                    }`}
                  >
                    {savedInList ? (
                      <Check className="w-4 h-4 text-[#60a5fa] stroke-[2.5]" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">{savedInList ? 'In List' : 'My List'}</span>
                  </button>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* RIGHT: Crisp Cinema Poster Showcase */}
          <div className="hidden md:flex md:col-span-5 lg:col-span-5 items-center justify-end">
            <AnimatePresence mode="wait">
              <motion.div
                key={`poster-${currentBook.id}`}
                initial={{ opacity: 0, scale: 0.92, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: -10 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="relative"
              >
                {/* Poster Ambient Halo */}
                <div
                  aria-hidden="true"
                  className="absolute -inset-4 rounded-3xl bg-[#1E90FF]/20 blur-2xl opacity-70 pointer-events-none"
                />
                <Link
                  to={getBookPath(currentBook)}
                  className="relative block group/poster rounded-2xl overflow-hidden ring-1 ring-white/20 shadow-[0_28px_70px_-15px_rgba(0,0,0,0.85)]"
                >
                  <img
                    src={resolveCoverUrl(currentBook.coverImage, 480)}
                    alt={`${currentBook.title} by ${currentBook.author}`}
                    width={260}
                    height={346}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_BOOK_COVER;
                    }}
                    className="w-52 lg:w-[260px] aspect-[3/4] object-cover transition-transform duration-500 group-hover/poster:scale-[1.04]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-white/5 opacity-80 group-hover/poster:opacity-50 transition-opacity" />
                </Link>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* ── Bottom Movie-App Poster Thumbnail Switcher & Progress Rail ── */}
        {total > 1 && (
          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-4">
            {/* Scrollable Mini-Poster Thumbnails */}
            <div
              className="flex items-center gap-2.5 sm:gap-3 overflow-x-auto py-1 scrollbar-none"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              {carouselBooks.map((book, idx) => {
                const isActive = idx === currentIndex;
                return (
                  <button
                    key={book.id || idx}
                    type="button"
                    onClick={() => goToSlide(idx)}
                    aria-label={`Spotlight: ${book.title}`}
                    aria-current={isActive ? 'true' : undefined}
                    className={`relative flex-shrink-0 flex items-center gap-2.5 p-1.5 pr-3 rounded-xl transition-all duration-300 cursor-pointer text-left overflow-hidden ${
                      isActive
                        ? 'bg-white/15 ring-1 ring-white/35 backdrop-blur-md'
                        : 'bg-white/5 hover:bg-white/10 opacity-65 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={resolveCoverUrl(book.coverImage, 160)}
                      alt={book.title}
                      width={36}
                      height={48}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_BOOK_COVER;
                      }}
                      className="w-9 h-12 rounded-lg object-cover flex-shrink-0"
                    />
                    <div className="hidden sm:block min-w-0 max-w-[120px] lg:max-w-[140px]">
                      <p className="text-xs font-semibold text-white truncate leading-tight">
                        {book.title}
                      </p>
                      <p className="text-[10px] text-slate-300/80 truncate mt-0.5">
                        {book.category || book.author}
                      </p>
                    </div>

                    {/* Active Autoplay Progress Bar along bottom edge */}
                    {isActive && (
                      <motion.div
                        key={`thumb-progress-${currentIndex}-${isPaused}`}
                        initial={{ width: '0%' }}
                        animate={{ width: isPaused ? '0%' : '100%' }}
                        transition={{ duration: AUTOPLAY_MS / 1000, ease: 'linear' }}
                        className="absolute bottom-0 left-0 h-[2.5px] bg-[#1E90FF]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Compact Slide Counter & Mobile Prev/Next */}
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="hidden xl:inline text-xs font-mono text-slate-400 mr-1">
                {String(currentIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={prevSlide}
                aria-label="Previous slide"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={nextSlide}
                aria-label="Next slide"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
