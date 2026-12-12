import { useState, useEffect, useCallback, lazy, Suspense, type MouseEvent } from 'react';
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
import { formatPrice } from '../../utils/currency';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';
import { HeroCarouselSkeleton } from '../ui/LoadingSkeleton';
import { useToast } from '../../context/ToastContext';
import type { Book } from '../../types';

const HeroThreeCanvas = lazy(() => import('./HeroThreeCanvas'));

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
  const navigate = useNavigate();
  const { success } = useToast();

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
    >
      {/* Interactive Three.js 3D Ambient Wave Backdrop (Plain White, Zero Borders) */}
      <Suspense fallback={null}>
        <HeroThreeCanvas slideIndex={currentIndex} />
      </Suspense>

      {/* Main Borderless Full-Bleed Editorial Hero Stage */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-10 sm:py-16 min-h-[410px] sm:min-h-[470px] flex items-center relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center w-full">
          {/* Left Column: Smoothly Animated Google Editorial Typography */}
          <div className="md:col-span-6 lg:col-span-6 flex flex-col items-start text-left">
            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={currentBook.id}
                custom={direction}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4 w-full"
              >
                <div className="flex items-center gap-2.5 flex-wrap">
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

                <h2 className="text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-[#202124] line-clamp-2 leading-[1.12] font-display">
                  {currentBook.title}
                </h2>

                <p className="text-sm sm:text-base text-[#5f6368] font-medium">
                  {currentBook.author}
                </p>

                <p className="text-xs sm:text-sm text-[#5f6368] line-clamp-2 sm:line-clamp-3 max-w-lg leading-relaxed">
                  {currentBook.description ||
                    'Instant digital PDF edition available with automated M-PESA checkout on MidusaElibrary.'}
                </p>

                {/* Price & Rating Row (No Borders) */}
                <div className="flex items-center gap-3.5 flex-wrap pt-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl sm:text-3xl font-bold text-[#202124] font-display">
                      {formatPrice(currentBook.price)}
                    </span>
                    {(currentBook.originalPrice ?? 0) > currentBook.price && (
                      <span className="text-sm text-[#64748b] line-through">
                        {formatPrice(currentBook.originalPrice)}
                      </span>
                    )}
                  </div>

                  {(currentBook.discountPercent ?? 0) > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#16a34a]/12 text-[#16a34a] text-xs font-semibold">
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

                {/* Plain Borderless Pill Actions */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={(e) => handleQuickAdd(e, currentBook)}
                    className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer active:scale-[0.98] ${
                      addedIds[currentBook.id]
                        ? 'bg-[#16a34a] text-white'
                        : 'bg-[#1E90FF] hover:bg-[#167CD9] text-white shadow-[0_4px_14px_rgba(30,144,255,0.28)]'
                    }`}
                  >
                    {addedIds[currentBook.id] ? (
                      <>
                        <Check className="w-4 h-4 stroke-[2.5]" />
                        <span>Added to cart</span>
                      </>
                    ) : (
                      <>
                        <ShoppingCart className="w-4 h-4" />
                        <span>Buy eBook · {formatPrice(currentBook.price)}</span>
                      </>
                    )}
                  </button>

                  <Link
                    to={getBookPath(currentBook)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#202124] text-xs sm:text-sm font-medium transition-colors cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4 text-[#1E90FF]" />
                    <span>Details</span>
                  </Link>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Right Column: Interactive 3D Coverflow Stage (Mouse Tilt + Side Previews, Zero Borders) */}
          <div
            className="md:col-span-6 lg:col-span-6 hidden sm:flex items-center justify-center relative h-[320px] sm:h-[360px]"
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
                className="absolute left-4 lg:left-8 z-10 opacity-45 hover:opacity-80 transition-all duration-300 cursor-pointer"
                style={{ transform: 'translateX(-12px) scale(0.76) rotateY(18deg)' }}
              >
                <img
                  src={resolveCoverUrl(prevBook.coverImage)}
                  alt={prevBook.title}
                  width={176}
                  height={235}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_BOOK_COVER;
                  }}
                  className="w-40 lg:w-44 aspect-[3/4] object-cover rounded-2xl shadow-[0_12px_28px_rgba(32,33,36,0.14)]"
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
                  x: direction * 54,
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
                  x: direction * -54,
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
                    src={resolveCoverUrl(currentBook.coverImage)}
                    alt={`${currentBook.title} by ${currentBook.author}`}
                    width={256}
                    height={340}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    animate={{ y: [0, -7, 0] }}
                    transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_BOOK_COVER;
                    }}
                    className="w-52 sm:w-56 md:w-64 aspect-[3/4] object-cover rounded-2xl shadow-[0_24px_54px_-12px_rgba(32,33,36,0.28)]"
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
                className="absolute right-4 lg:right-8 z-10 opacity-45 hover:opacity-80 transition-all duration-300 cursor-pointer"
                style={{ transform: 'translateX(12px) scale(0.76) rotateY(-18deg)' }}
              >
                <img
                  src={resolveCoverUrl(nextBook.coverImage)}
                  alt={nextBook.title}
                  width={176}
                  height={235}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_BOOK_COVER;
                  }}
                  className="w-40 lg:w-44 aspect-[3/4] object-cover rounded-2xl shadow-[0_12px_28px_rgba(32,33,36,0.14)]"
                />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Minimalist Borderless Carousel Controls */}
      {total > 1 && (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 pb-6 flex items-center justify-between relative z-10">
          {/* Progress Pills */}
          <div className="flex items-center gap-2">
            {carouselBooks.map((b, idx) => (
              <button
                key={b.id || idx}
                type="button"
                onClick={() => goToSlide(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className="h-1.5 rounded-full cursor-pointer overflow-hidden bg-[#e8eaed] transition-all duration-300"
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

          {/* Clean Borderless Prev / Next Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prevSlide}
              aria-label="Previous slide"
              className="w-9 h-9 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#3c4043] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next slide"
              className="w-9 h-9 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#3c4043] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
