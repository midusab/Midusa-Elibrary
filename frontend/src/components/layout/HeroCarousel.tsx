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
  Info,
  ShoppingCart,
  Star,
  Check,
  Plus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../context/CurrencyContext';
import { useWishlist } from '../../context/WishlistContext';
import { resolveCoverUrl, buildCoverSrcSet, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';
import { HeroCarouselSkeleton } from '../ui/LoadingSkeleton';
import { useToast } from '../../context/ToastContext';
import type { Book } from '../../types';

const AUTOPLAY_MS = 4500;

function getSynopsis(text?: string | null, maxLen = 165): string {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) {
    return 'Instant digital PDF edition delivered straight to your library right after checkout.';
  }
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 75 ? sliced.slice(0, lastSpace) : sliced).replace(/[.,;:!?-]+$/, '')}…`;
}

const slideBgVariants = {
  enter: (dir: number) => ({
    x: dir > 0 ? '100%' : '-100%',
    opacity: 0.65,
  }),
  center: {
    x: '0%',
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir > 0 ? '-100%' : '100%',
    opacity: 0.65,
  }),
};

const slideContentVariants = {
  enter: (dir: number) => ({
    x: dir > 0 ? 36 : -36,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir > 0 ? -36 : 36,
    opacity: 0,
  }),
};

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
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const navigate = useNavigate();
  const { isAuthenticated, openAuthModal } = useAuth();
  const { success } = useToast();
  const { formatPrice } = useCurrency();
  const { isInWishlist, toggleWishlist } = useWishlist();

  const carouselBooks = books.slice(0, 6);
  const total = carouselBooks.length;

  const goToSlide = useCallback(
    (nextIdx: number) => {
      if (total <= 1) return;
      const wrapped = (nextIdx + total) % total;
      setDirection(nextIdx >= currentIndex ? 1 : -1);
      setCurrentIndex(wrapped);
    },
    [currentIndex, total]
  );

  const nextSlide = useCallback(() => {
    if (total <= 1) return;
    setDirection(1);
    setCurrentIndex((prev) => (prev + 1) % total);
  }, [total]);

  const prevSlide = useCallback(() => {
    if (total <= 1) return;
    setDirection(-1);
    setCurrentIndex((prev) => (prev - 1 + total) % total);
  }, [total]);

  useEffect(() => {
    if (total <= 1 || isPaused) return;
    const timer = setTimeout(() => {
      setDirection(1);
      setCurrentIndex((prev) => (prev + 1) % total);
    }, AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [currentIndex, isPaused, total]);

  const handleQuickBuy = (e: MouseEvent<HTMLButtonElement>, book: Book) => {
    e.preventDefault();
    e.stopPropagation();
    if (onAddToCart) onAddToCart(book);
    setAddedIds((prev) => ({ ...prev, [book.id]: true }));
    if (!isAuthenticated) {
      openAuthModal({ redirectPath: '/checkout', reason: 'checkout' });
      return;
    }
    navigate('/checkout');
  };

  const handleToggleList = (e: MouseEvent<HTMLButtonElement>, book: Book) => {
    e.preventDefault();
    e.stopPropagation();
    const alreadySaved = isInWishlist(book.id);
    toggleWishlist(book);
    success(alreadySaved ? 'Removed from wishlist' : 'Saved to wishlist');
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
      id="hero-section"
      aria-label="Featured eBooks Carousel"
      className="relative w-full bg-[#090b10] text-white overflow-hidden select-none scroll-mt-20"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* ── Full-Bleed Book Cover Background with Continuous Carousel Animation ── */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <AnimatePresence initial={false} custom={direction} mode="sync">
          <motion.div
            key={`hero-bg-${currentBook.id}`}
            custom={direction}
            variants={slideBgVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0"
          >
            <motion.img
              src={resolveCoverUrl(currentBook.coverImage, 1920)}
              srcSet={buildCoverSrcSet(currentBook.coverImage, [960, 1440, 1920])}
              sizes="100vw"
              alt={`${currentBook.title} by ${currentBook.author}`}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              initial={{ scale: 1 }}
              animate={{ scale: 1.05 }}
              transition={{ duration: AUTOPLAY_MS / 1000, ease: 'linear' }}
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = DEFAULT_BOOK_COVER;
              }}
              className="w-full h-full object-cover object-[center_22%] contrast-[1.03] saturate-[1.05]"
            />
          </motion.div>
        </AnimatePresence>

        {/* Cinematic Directional Vignettes for Clean Readability Over Full Cover Art */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#090b10]/90 via-[#090b10]/45 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090b10]/95 via-[#090b10]/15 to-transparent" />
      </div>

      {/* ── Main Hero Content Stage ── */}
      <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 pt-16 sm:pt-24 lg:pt-28 pb-7 sm:pb-10 min-h-[430px] sm:min-h-[510px] lg:min-h-[560px] flex flex-col justify-end gap-6 sm:gap-8">
        <div className="max-w-2xl">
          <AnimatePresence initial={false} custom={direction} mode="wait">
            <motion.div
              key={`hero-content-${currentBook.id}`}
              custom={direction}
              variants={slideContentVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-3 sm:space-y-4"
            >
              {/* Title */}
              <h2 className="text-3xl sm:text-5xl lg:text-[52px] font-extrabold tracking-tight text-white leading-[1.08] line-clamp-2 drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)] font-display">
                {currentBook.title}
              </h2>

              {/* Author */}
              <p className="text-sm sm:text-base text-slate-200 font-medium drop-shadow-sm">
                {currentBook.author}
              </p>

              {/* Price & Rating Close Together */}
              <div className="flex items-center flex-wrap gap-3 pt-0.5">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-bold text-white font-display">
                    {formatPrice(currentBook.price)}
                  </span>
                  {isDiscounted && (currentBook.originalPrice ?? 0) > currentBook.price && (
                    <span className="text-sm sm:text-base font-semibold text-[#F40009] line-through">
                      {formatPrice(currentBook.originalPrice)}
                    </span>
                  )}
                </div>

                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/12 border border-white/15 backdrop-blur-md text-xs sm:text-sm font-semibold text-white">
                  <Star className="w-3.5 h-3.5 fill-[#fbbc04] text-[#fbbc04]" />
                  <span>{ratingValue}</span>
                </div>
              </div>

              {/* Synopsis */}
              <p className="text-slate-200/90 text-xs sm:text-sm lg:text-[15px] leading-relaxed max-w-xl line-clamp-3 drop-shadow-sm">
                {getSynopsis(currentBook.description, 165)}
              </p>

              {/* Action Buttons (Consistent Rounded-Full Brand Style) */}
              <div className="flex items-center flex-wrap gap-2.5 sm:gap-3 pt-1.5">
                <button
                  type="button"
                  onClick={(e) => handleQuickBuy(e, currentBook)}
                  className={`inline-flex items-center justify-center gap-2 px-5 sm:px-7 min-h-[44px] py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer active:scale-[0.98] ${
                    addedIds[currentBook.id]
                      ? 'bg-[#16a34a] text-white shadow-[0_6px_20px_rgba(22,163,74,0.4)]'
                      : 'bg-[#1E90FF] hover:bg-[#167CD9] text-white shadow-[0_8px_24px_rgba(30,144,255,0.4)]'
                  }`}
                >
                  {addedIds[currentBook.id] ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Opening Checkout…</span>
                    </>
                  ) : (
                    <>
                      <ShoppingCart className="w-4 h-4" />
                      <span>Buy Now · {formatPrice(currentBook.price)}</span>
                    </>
                  )}
                </button>

                <Link
                  to={getBookPath(currentBook)}
                  className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 min-h-[44px] py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs sm:text-sm font-semibold backdrop-blur-md border border-white/20 transition-colors cursor-pointer"
                >
                  <Info className="w-4 h-4" />
                  <span>Details</span>
                </Link>

                <button
                  type="button"
                  onClick={(e) => handleToggleList(e, currentBook)}
                  aria-label={savedInList ? 'Remove from wishlist' : 'Save to wishlist'}
                  className={`inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] py-2.5 rounded-full border backdrop-blur-md text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    savedInList
                      ? 'bg-[#1E90FF]/25 border-[#1E90FF]/60 text-white'
                      : 'bg-white/10 hover:bg-white/20 border-white/20 text-white/95'
                  }`}
                >
                  {savedInList ? (
                    <Check className="w-4 h-4 text-[#60a5fa] stroke-[2.5]" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span className="hidden sm:inline">{savedInList ? 'Saved' : 'My List'}</span>
                </button>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Minimal Progress Pills (No Arrows, No Numbers) */}
        {total > 1 && (
          <div className="flex items-center gap-2 pt-1">
            {carouselBooks.map((book, idx) => {
              const isActive = idx === currentIndex;
              return (
                <button
                  key={book.id || idx}
                  type="button"
                  onClick={() => goToSlide(idx)}
                  aria-label={`View ${book.title}`}
                  className="h-1.5 rounded-full cursor-pointer overflow-hidden bg-white/25 transition-all duration-300"
                  style={{ width: isActive ? 36 : 10 }}
                >
                  {isActive ? (
                    <motion.div
                      key={`progress-${currentIndex}-${isPaused}`}
                      initial={{ width: '0%' }}
                      animate={{ width: isPaused ? '0%' : '100%' }}
                      transition={{ duration: AUTOPLAY_MS / 1000, ease: 'linear' }}
                      className="h-full bg-[#1E90FF]"
                    />
                  ) : (
                    <div
                      className={`h-full bg-white ${
                        idx < currentIndex ? 'w-full opacity-40' : 'w-0'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
