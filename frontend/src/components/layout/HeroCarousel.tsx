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
  Flame
} from 'lucide-react';
import { formatPrice } from '../../utils/currency';
import { resolveCoverUrl } from '../../utils/imageUrl';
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
    }, 5000);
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
      <div className="relative bg-[#14171c] text-white overflow-hidden rounded-3xl border border-[#e2e8f0] shadow-[0_8px_28px_rgba(32,33,36,0.12)] select-none">
        {/* Full-Bleed Animated Book Cover Background with Smooth Cross-Fade */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {carouselBooks.map((b, idx) => {
            const isActive = idx === currentIndex;
            return (
              <div
                key={b.id || idx}
                className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
                  isActive ? 'opacity-100 z-10' : 'opacity-0 z-0'
                }`}
              >
                <img
                  src={resolveCoverUrl(b.coverImage)}
                  alt={b.title ? `${b.title} cover preview` : 'eBook cover preview'}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  fetchPriority={idx === 0 ? 'high' : 'low'}
                  decoding="async"
                  className={`w-full h-full object-cover object-center md:object-right transition-transform duration-7000 ease-out ${
                    isActive ? 'scale-105' : 'scale-100'
                  }`}
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#14171c] via-[#14171c]/88 md:via-[#14171c]/75 to-[#14171c]/30" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#14171c]/90 via-transparent to-[#14171c]/50" />
              </div>
            );
          })}
        </div>

        {/* Subtle Brand Accent Glow */}
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-[#1E90FF]/20 rounded-full blur-[120px] pointer-events-none z-10" />

        {/* Main Slide Content */}
        <div className="px-6 sm:px-10 lg:px-14 py-9 sm:py-14 min-h-[360px] sm:min-h-[430px] flex items-center relative z-20">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center w-full">
            {/* Left Column: Typography & Material 3 Pill CTAs */}
            <div className="md:col-span-7 flex flex-col items-start text-left">
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentBook.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-3.5 w-full"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1E90FF] text-white text-[11px] font-semibold tracking-wide">
                      <Flame className="w-3.5 h-3.5 fill-white" />
                      <span>New arrival</span>
                    </span>
                    <span className="text-xs font-medium text-white/75">
                      Featured eBook
                    </span>
                  </div>

                  <h2 className="text-2xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white line-clamp-2 leading-[1.15] font-display">
                    {currentBook.title}
                  </h2>

                  <p className="text-xs sm:text-sm text-slate-300 font-medium">
                    By <span className="text-white font-semibold">{currentBook.author}</span>
                  </p>

                  <p className="text-xs sm:text-sm text-slate-300/90 line-clamp-3 max-w-xl leading-relaxed">
                    {currentBook.description ||
                      'Explore this featured digital edition with instant M-PESA delivery on MidusaElibrary.'}
                  </p>

                  {/* Price & Rating */}
                  <div className="flex items-center gap-3.5 flex-wrap pt-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl sm:text-3xl font-bold text-white font-display">
                        {formatPrice(currentBook.price)}
                      </span>
                      {(currentBook.originalPrice ?? 0) > currentBook.price && (
                        <span className="text-sm text-slate-400 line-through">
                          {formatPrice(currentBook.originalPrice)}
                        </span>
                      )}
                    </div>

                    {(currentBook.discountPercent ?? 0) > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#16a34a] text-white text-[11px] font-semibold">
                        -{currentBook.discountPercent}% off
                      </span>
                    )}

                    <div className="flex items-center gap-1 text-xs bg-white/10 backdrop-blur-md border border-white/15 px-2.5 py-1 rounded-full">
                      <span className="font-semibold text-white">{currentBook.rating || 4.9}</span>
                      <Star className="w-3.5 h-3.5 fill-[#fbbc04] text-[#fbbc04]" />
                    </div>
                  </div>

                  {/* Material 3 Pill Action Buttons */}
                  <div
                    className="flex flex-wrap items-center gap-3 pt-2"
                    onMouseEnter={() => setIsPaused(true)}
                    onMouseLeave={() => setIsPaused(false)}
                  >
                    <button
                      type="button"
                      onClick={(e) => handleQuickAdd(e, currentBook)}
                      className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-md active:scale-[0.98] ${
                        addedIds[currentBook.id]
                          ? 'bg-[#16a34a] text-white'
                          : 'bg-[#1E90FF] hover:bg-[#167CD9] text-white'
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
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-white hover:bg-[#f1f3f4] text-[#202124] text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-sm active:scale-[0.98]"
                    >
                      <BookOpen className="w-4 h-4 text-[#1E90FF]" />
                      <span>Details</span>
                    </Link>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Right Column: Clean Elevated Cover Artwork */}
            <div className="md:col-span-5 hidden sm:flex items-center justify-center relative">
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentBook.id}
                  initial={{ opacity: 0, scale: 0.94, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -12 }}
                  transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                  className="relative"
                >
                  <Link
                    to={getBookPath(currentBook)}
                    className="relative group block cursor-pointer transition-transform duration-300 hover:scale-[1.03]"
                  >
                    <div
                      className="absolute -inset-6 rounded-full blur-3xl opacity-50 group-hover:opacity-75 transition-opacity duration-500 pointer-events-none"
                      style={{
                        background: 'radial-gradient(circle, rgba(30,144,255,0.4) 0%, transparent 72%)',
                      }}
                    />
                    <img
                      src={resolveCoverUrl(currentBook.coverImage)}
                      alt={`${currentBook.title} by ${currentBook.author}`}
                      width={260}
                      height={346}
                      loading="lazy"
                      decoding="async"
                      className="relative w-52 sm:w-60 md:w-64 aspect-[3/4] object-cover rounded-2xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.85)] border border-white/10"
                    />
                  </Link>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Material 3 Circular Edge Arrows */}
        {carouselBooks.length > 1 && (
          <>
            <button
              type="button"
              onClick={prevSlide}
              aria-label="Previous slide"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 backdrop-blur-md border border-white/15 flex items-center justify-center text-white transition-all cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next slide"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 backdrop-blur-md border border-white/15 flex items-center justify-center text-white transition-all cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* Progress Indicator Pills */}
        {carouselBooks.length > 1 && (
          <div className="absolute bottom-4 right-6 sm:right-10 z-30 flex items-center gap-2">
            {carouselBooks.map((b, idx) => (
              <button
                key={b.id || idx}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className="h-1.5 rounded-full cursor-pointer overflow-hidden bg-white/30 transition-all duration-300"
                style={{ width: idx === currentIndex ? 36 : 10 }}
              >
                {idx === currentIndex ? (
                  <motion.div
                    key={`progress-${currentIndex}-${isPaused}`}
                    initial={{ width: '0%' }}
                    animate={{ width: isPaused ? '0%' : '100%' }}
                    transition={{ duration: 5, ease: 'linear' }}
                    className="h-full bg-[#1E90FF]"
                  />
                ) : (
                  <div
                    className={`h-full bg-[#1E90FF] ${
                      idx < currentIndex ? 'w-full opacity-60' : 'w-0'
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
