import { useState, useEffect, useCallback, useRef, lazy, Suspense, type MouseEvent, type TouchEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  BookOpen,
  ShoppingCart,
  Star,
  Check,
  Sparkles,
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';
import { HeroCarouselSkeleton } from '../ui/LoadingSkeleton';
import { useToast } from '../../context/ToastContext';
import type { Book } from '../../types';

const HeroThreeCanvas = lazy(() => import('./HeroThreeCanvas'));

function shouldLoadThreeCanvas(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }
  const conn = (navigator as any)?.connection;
  if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
    return false;
  }
  return true;
}

function getShortTeaser(text?: string | null, maxLen = 105): string {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) {
    return 'Instant digital PDF edition with fast M-Pesa & global card checkout.';
  }
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 50 ? sliced.slice(0, lastSpace) : sliced).replace(/[.,;:!?-]+$/, '')}…`;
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
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [mountThree, setMountThree] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const navigate = useNavigate();
  const { success } = useToast();
  const { formatPrice } = useCurrency();

  // Defer downloading the 529 kB Three.js chunk until after initial paint / LCP
  useEffect(() => {
    if (!shouldLoadThreeCanvas()) return;
    let cancelled = false;
    const activate = () => {
      if (!cancelled) setMountThree(true);
    };
    if ('requestIdleCallback' in window) {
      const id = (window as any).requestIdleCallback(activate, { timeout: 1200 });
      return () => {
        cancelled = true;
        (window as any).cancelIdleCallback?.(id);
      };
    }
    const timer = setTimeout(activate, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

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
    const interval = setInterval(() => {
      setDirection(1);
      setCurrentIndex((prev) => (prev + 1) % total);
    }, 5500);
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

  const handleStageMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -ny * 10, ry: nx * 12 });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  // Mobile thumb swipe gestures for effortless book rotation
  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
    setIsPaused(true);
  };

  const handleTouchEnd = (e: TouchEvent<HTMLElement>) => {
    setIsPaused(false);
    if (touchStartXRef.current === null || touchStartYRef.current === null || !e.changedTouches.length) {
      return;
    }
    const dx = e.changedTouches[0].clientX - touchStartXRef.current;
    const dy = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    // Trigger slide swap only on intentional horizontal swipe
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
  const prevBook = total > 1 ? carouselBooks[(currentIndex - 1 + total) % total] : null;
  const nextBook = total > 2 ? carouselBooks[(currentIndex + 1) % total] : null;

  return (
    <section
      className="relative w-full bg-white text-[#202124] overflow-hidden select-none"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => {
        setIsPaused(false);
        resetTilt();
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Instant lightweight CSS DodgerBlue wash before/when Three.js defers */}
      {!mountThree && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-32 sm:h-44 pointer-events-none z-0"
          style={{
            background:
              'linear-gradient(to top, rgba(30, 144, 255, 0.12) 0%, rgba(30, 144, 255, 0.04) 48%, rgba(255, 255, 255, 0) 100%)',
          }}
        />
      )}

      {/* Interactive Three.js 3D Ambient Wave Backdrop (Deferred after LCP) */}
      {mountThree && (
        <Suspense fallback={null}>
          <HeroThreeCanvas slideIndex={currentIndex} />
        </Suspense>
      )}

      {/* Main Borderless Full-Bleed Editorial Hero Stage */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 pt-5 pb-6 sm:py-14 lg:py-16 min-h-[380px] sm:min-h-[460px] flex items-center relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 lg:gap-12 items-center w-full">
          {/* Left Column (Order 2 on mobile so the rotating 3D book cover shines first!) */}
          <div className="order-2 md:order-1 md:col-span-6 lg:col-span-6 flex flex-col items-center md:items-start text-center md:text-left">
            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={currentBook.id}
                custom={direction}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-3 sm:space-y-4 w-full flex flex-col items-center md:items-start"
              >
                <div className="flex items-center justify-center md:justify-start gap-2.5 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F3FF] text-[#1063B0] text-xs font-semibold">
                    <Sparkles className="w-3.5 h-3.5 text-[#1E90FF]" />
                    <span>Featured eBook</span>
                  </span>
                  {currentBook.category && (
                    <span className="text-xs font-medium text-[#64748b]">
                      {currentBook.category}
                    </span>
                  )}
                </div>

                <h2 className="text-2xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-[#202124] line-clamp-2 leading-[1.14] font-display max-w-md md:max-w-none">
                  {currentBook.title}
                </h2>

                <p className="text-sm sm:text-base text-[#5f6368] font-medium">
                  {currentBook.author}
                </p>

                <p className="hidden sm:block text-xs sm:text-sm text-[#5f6368] line-clamp-2 max-w-md leading-relaxed">
                  {getShortTeaser(currentBook.description, 105)}
                </p>

                {/* Price & Rating Row (No Borders) */}
                {(() => {
                  const isDiscounted =
                    (currentBook.discountPercent ?? 0) > 0 ||
                    (currentBook.originalPrice ?? 0) > currentBook.price;
                  return (
                    <div className="flex items-center justify-center md:justify-start gap-3 flex-wrap pt-0.5">
                      <div className="flex items-baseline gap-2">
                        <span
                          className={`text-2xl sm:text-3xl font-bold font-display ${
                            isDiscounted ? 'text-[#F40009]' : 'text-[#202124]'
                          }`}
                        >
                          {formatPrice(currentBook.price)}
                        </span>
                        {(currentBook.originalPrice ?? 0) > currentBook.price && (
                          <span className="text-sm text-[#64748b] line-through">
                            {formatPrice(currentBook.originalPrice)}
                          </span>
                        )}
                      </div>

                      {(currentBook.discountPercent ?? 0) > 0 && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#F40009]/10 text-[#F40009] text-xs font-semibold">
                          Save {currentBook.discountPercent}%
                        </span>
                      )}

                      <div className="inline-flex items-center gap-1 text-xs text-[#5f6368] bg-[#f8f9fa] px-2.5 py-1 rounded-full">
                        <span className="font-semibold text-[#202124]">
                          {Number(currentBook.rating || 4.9).toFixed(1)}
                        </span>
                        <Star className="w-3.5 h-3.5 fill-[#fbbc04] text-[#fbbc04]" />
                      </div>
                    </div>
                  );
                })()}

                {/* Plain Borderless Pill Actions (44px+ Mobile Touch Targets) */}
                <div className="flex items-center justify-center md:justify-start gap-2.5 sm:gap-3 pt-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={(e) => handleQuickAdd(e, currentBook)}
                    className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 sm:px-6 min-h-[44px] py-2.5 sm:py-3 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer active:scale-[0.98] ${
                      addedIds[currentBook.id]
                        ? 'bg-[#16a34a] text-white'
                        : 'bg-[#1E90FF] hover:bg-[#167CD9] text-white shadow-[0_4px_14px_rgba(30,144,255,0.28)]'
                    }`}
                  >
                    {addedIds[currentBook.id] ? (
                      <>
                        <Check className="w-4 h-4 stroke-[2.5]" />
                        <span>Added</span>
                      </>
                    ) : (
                      <>
                        <ShoppingCart className="w-4 h-4" />
                        <span>Buy · {formatPrice(currentBook.price)}</span>
                      </>
                    )}
                  </button>

                  <Link
                    to={getBookPath(currentBook)}
                    className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] py-2.5 sm:py-3 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#202124] text-xs sm:text-sm font-medium transition-colors cursor-pointer flex-shrink-0"
                  >
                    <BookOpen className="w-4 h-4 text-[#1E90FF]" />
                    <span>Details</span>
                  </Link>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Right Column (Order 1 on Mobile: Visible & Swipeable 3D Coverflow Stage on All Screens!) */}
          <div
            className="order-1 md:order-2 md:col-span-6 lg:col-span-6 flex items-center justify-center relative h-[220px] sm:h-[310px] md:h-[360px]"
            style={{ perspective: '1200px' }}
            onMouseMove={handleStageMouseMove}
            onMouseLeave={resetTilt}
          >
            {/* Left Peek Cover */}
            {prevBook && (
              <button
                type="button"
                onClick={prevSlide}
                aria-label={`View ${prevBook.title}`}
                className="absolute left-3 sm:left-8 md:left-4 lg:left-8 z-10 opacity-40 hover:opacity-80 transition-all duration-300 cursor-pointer"
                style={{ transform: 'translateX(-10px) scale(0.75) rotateY(18deg)' }}
              >
                <img
                  src={resolveCoverUrl(prevBook.coverImage, 320)}
                  alt={prevBook.title}
                  width={160}
                  height={213}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_BOOK_COVER;
                  }}
                  className="w-28 sm:w-36 lg:w-44 aspect-[3/4] object-cover rounded-2xl shadow-[0_12px_28px_rgba(32,33,36,0.14)]"
                />
              </button>
            )}

            {/* Center Active Book Cover with Smooth 1-Second 3D Rotation Swap & Mouse Tilt */}
            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={currentBook.id}
                custom={direction}
                initial={{
                  opacity: 0,
                  x: direction * 48,
                  scale: 0.86,
                  rotateY: direction * 90,
                }}
                animate={{
                  opacity: 1,
                  x: 0,
                  scale: 1,
                  rotateX: tilt.rx,
                  rotateY: tilt.ry,
                }}
                exit={{
                  opacity: 0,
                  x: direction * -48,
                  scale: 0.86,
                  rotateY: direction * -90,
                  transition: { duration: 0.45, ease: [0.4, 0, 0.2, 1] },
                }}
                transition={{
                  opacity: { duration: 0.55, ease: 'easeOut' },
                  x: { duration: 1.0, ease: [0.22, 1, 0.36, 1] },
                  scale: { duration: 1.0, ease: [0.22, 1, 0.36, 1] },
                  rotateY: { duration: 1.0, ease: [0.22, 1, 0.36, 1] },
                  rotateX: { type: 'spring', stiffness: 160, damping: 20 },
                }}
                className="relative z-20"
                style={{ transformStyle: 'preserve-3d', backfaceVisibility: 'hidden' }}
              >
                <Link to={getBookPath(currentBook)} className="block group">
                  <motion.img
                    src={resolveCoverUrl(currentBook.coverImage, 480)}
                    alt={`${currentBook.title} by ${currentBook.author}`}
                    width={256}
                    height={340}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    animate={{ y: [0, -6, 0] }}
                    transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_BOOK_COVER;
                    }}
                    className="w-36 sm:w-52 md:w-64 aspect-[3/4] object-cover rounded-2xl shadow-[0_20px_46px_-12px_rgba(32,33,36,0.28)]"
                  />
                </Link>
              </motion.div>
            </AnimatePresence>

            {/* Right Peek Cover */}
            {nextBook && (
              <button
                type="button"
                onClick={nextSlide}
                aria-label={`View ${nextBook.title}`}
                className="absolute right-3 sm:right-8 md:right-4 lg:right-8 z-10 opacity-40 hover:opacity-80 transition-all duration-300 cursor-pointer"
                style={{ transform: 'translateX(10px) scale(0.75) rotateY(-18deg)' }}
              >
                <img
                  src={resolveCoverUrl(nextBook.coverImage, 320)}
                  alt={nextBook.title}
                  width={160}
                  height={213}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_BOOK_COVER;
                  }}
                  className="w-28 sm:w-36 lg:w-44 aspect-[3/4] object-cover rounded-2xl shadow-[0_12px_28px_rgba(32,33,36,0.14)]"
                />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Minimalist Borderless Carousel Controls */}
      {total > 1 && (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 pb-5 sm:pb-6 flex items-center justify-between relative z-10">
          {/* Progress Pills */}
          <div className="flex items-center gap-2">
            {carouselBooks.map((b, idx) => (
              <button
                key={b.id || idx}
                type="button"
                onClick={() => goToSlide(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className="h-2 sm:h-1.5 rounded-full cursor-pointer overflow-hidden bg-[#e8eaed] transition-all duration-300"
                style={{ width: idx === currentIndex ? 36 : 10 }}
              >
                {idx === currentIndex ? (
                  <motion.div
                    key={`progress-${currentIndex}-${isPaused}`}
                    initial={{ width: '0%' }}
                    animate={{ width: isPaused ? '0%' : '100%' }}
                    transition={{ duration: 5.5, ease: 'linear' }}
                    className="h-full bg-[#1E90FF]"
                  />
                ) : (
                  <div
                    className={`h-full bg-[#1E90FF] ${
                      idx < currentIndex ? 'w-full opacity-35' : 'w-0'
                    }`}
                  />
                )}
              </button>
            ))}
          </div>

          {/* Clean Borderless Prev / Next Buttons (40px touch target) */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prevSlide}
              aria-label="Previous slide"
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#3c4043] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next slide"
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#3c4043] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
