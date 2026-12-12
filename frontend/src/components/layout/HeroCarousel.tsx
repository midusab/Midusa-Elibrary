import { useState, useEffect, useCallback, type MouseEvent } from 'react';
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
  const navigate = useNavigate();
  const { success } = useToast();

  const carouselBooks = books.slice(0, 5);

  const nextSlide = useCallback(() => {
    if (carouselBooks.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % carouselBooks.length);
  }, [carouselBooks.length]);

  const prevSlide = useCallback(() => {
    if (carouselBooks.length <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + carouselBooks.length) % carouselBooks.length);
  }, [carouselBooks.length]);

  useEffect(() => {
    if (carouselBooks.length <= 1 || isPaused) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % carouselBooks.length);
    }, 5500);
    return () => clearInterval(interval);
  }, [currentIndex, isPaused, carouselBooks.length]);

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

  if (loading) {
    return <HeroCarouselSkeleton />;
  }

  if (carouselBooks.length === 0) {
    return null;
  }

  const currentBook = carouselBooks[currentIndex] || carouselBooks[0];

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 pt-4 sm:pt-6">
      <div
        className="relative bg-[#f8f9fa] text-[#202124] overflow-hidden rounded-3xl border border-[#dadce0] select-none"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        {/* Subtle Material 3 Tonal Wash on Right Half */}
        <div
          className="absolute inset-y-0 right-0 w-1/2 hidden md:block pointer-events-none"
          style={{
            background: 'linear-gradient(135deg, rgba(232,243,255,0.45) 0%, rgba(232,243,255,0.85) 100%)',
          }}
        />

        {/* Editorial Slide Content */}
        <div className="px-6 sm:px-12 lg:px-16 py-8 sm:py-12 min-h-[340px] sm:min-h-[400px] flex items-center relative z-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center w-full">
            {/* Left Column: Crisp Google Store Editorial Copy */}
            <div className="md:col-span-7 flex flex-col items-start text-left">
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentBook.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}
                  className="space-y-3.5 w-full"
                >
                  <div className="flex items-center gap-2 flex-wrap">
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

                  <h2 className="text-2xl sm:text-4xl lg:text-[40px] font-bold tracking-tight text-[#202124] line-clamp-2 leading-[1.15] font-display">
                    {currentBook.title}
                  </h2>

                  <p className="text-sm text-[#5f6368] font-medium">
                    {currentBook.author}
                  </p>

                  <p className="text-xs sm:text-sm text-[#5f6368] line-clamp-2 sm:line-clamp-3 max-w-xl leading-relaxed">
                    {currentBook.description ||
                      'Instant digital PDF edition available with automated M-PESA checkout on MidusaElibrary.'}
                  </p>

                  {/* Clean Price & Rating Row */}
                  <div className="flex items-center gap-3.5 flex-wrap pt-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl sm:text-[28px] font-bold text-[#202124] font-display">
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

                    <div className="inline-flex items-center gap-1 text-xs text-[#5f6368] bg-white border border-[#dadce0] px-2.5 py-1 rounded-full">
                      <span className="font-semibold text-[#202124]">
                        {Number(currentBook.rating || 4.9).toFixed(1)}
                      </span>
                      <Star className="w-3.5 h-3.5 fill-[#fbbc04] text-[#fbbc04]" />
                    </div>
                  </div>

                  {/* Material 3 Pill Action Buttons */}
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={(e) => handleQuickAdd(e, currentBook)}
                      className={`inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer active:scale-[0.98] ${
                        addedIds[currentBook.id]
                          ? 'bg-[#16a34a] text-white'
                          : 'bg-[#1E90FF] hover:bg-[#167CD9] text-white shadow-xs'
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
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-white hover:bg-[#f1f3f4] text-[#202124] border border-[#dadce0] text-xs sm:text-sm font-medium transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4 text-[#1E90FF]" />
                      <span>Details</span>
                    </Link>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Right Column: Sharp Editorial Book Cover */}
            <div className="md:col-span-5 hidden sm:flex items-center justify-center">
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentBook.id}
                  initial={{ opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97, y: -8 }}
                  transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
                >
                  <Link
                    to={getBookPath(currentBook)}
                    className="group block cursor-pointer"
                  >
                    <img
                      src={resolveCoverUrl(currentBook.coverImage)}
                      alt={`${currentBook.title} by ${currentBook.author}`}
                      width={240}
                      height={320}
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_BOOK_COVER;
                      }}
                      className="w-48 sm:w-56 md:w-60 aspect-[3/4] object-cover rounded-2xl shadow-[0_16px_40px_rgba(32,33,36,0.2)] border border-[#dadce0]/80 transition-transform duration-300 group-hover:-translate-y-1"
                    />
                  </Link>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Clean Material 3 Circular Navigation Arrows */}
        {carouselBooks.length > 1 && (
          <>
            <button
              type="button"
              onClick={prevSlide}
              aria-label="Previous slide"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white hover:bg-[#f1f3f4] border border-[#dadce0] shadow-xs items-center justify-center text-[#3c4043] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next slide"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white hover:bg-[#f1f3f4] border border-[#dadce0] shadow-xs items-center justify-center text-[#3c4043] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}

        {/* Minimalist Material 3 Progress Pills */}
        {carouselBooks.length > 1 && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-10 z-20 flex items-center gap-1.5">
            {carouselBooks.map((b, idx) => (
              <button
                key={b.id || idx}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className="h-1.5 rounded-full cursor-pointer overflow-hidden bg-[#dadce0] transition-all duration-300"
                style={{ width: idx === currentIndex ? 32 : 8 }}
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
                      idx < currentIndex ? 'w-full opacity-40' : 'w-0'
                    }`}
                  />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
