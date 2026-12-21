import { useState, useRef, useEffect, useCallback, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Zap, ArrowRight, Plus, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useFlashSale } from '../../context/FlashSaleContext';
import { useCurrency } from '../../context/CurrencyContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { recordBookClick } from '../../services/api';
import { resolveCoverUrl, buildCoverSrcSet, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';
import type { Book } from '../../types';

const AUTO_SCROLL_SPEED_PX_PER_SEC = 36;
const ARROW_PAUSE_MS = 750;

export default function FlashSaleBanner({ books = [] }: { books?: Book[] }) {
  const { isLive, flashSale, countdown, remainingSeconds, isBookInFlashSale, getDiscountedPrice } =
    useFlashSale();
  const { formatPrice } = useCurrency();
  const { addToCart } = useCart();
  const { success } = useToast();
  const navigate = useNavigate();
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [isLooping, setIsLooping] = useState(false);

  const railRef = useRef<HTMLDivElement | null>(null);
  const isPausedRef = useRef(false);
  const pauseUntilRef = useRef(0);
  const carryPxRef = useRef(0);

  const saleBooks: Book[] =
    flashSale && Array.isArray(flashSale.books) && flashSale.books.length > 0
      ? flashSale.books
      : books.filter((b) => isBookInFlashSale(b.id));

  const saleBooksCount = saleBooks.length;

  // Measure whether a single set of cards overflows the rail so we can enable seamless looping
  useEffect(() => {
    if (!isLive || !flashSale || saleBooksCount <= 1) {
      setIsLooping(false);
      return;
    }

    const el = railRef.current;
    if (!el) return;

    const checkOverflow = () => {
      const singleWidth = isLooping ? el.scrollWidth / 2 : el.scrollWidth;
      const shouldLoop = singleWidth > el.clientWidth + 4;
      setIsLooping((prev) => (prev === shouldLoop ? prev : shouldLoop));
    };

    checkOverflow();

    const ro = new ResizeObserver(checkOverflow);
    ro.observe(el);
    window.addEventListener('resize', checkOverflow);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', checkOverflow);
    };
  }, [isLive, flashSale, saleBooksCount, isLooping]);

  // Continuous horizontal auto-scroll animation (pauses on hover/touch/arrow click & respects reduced motion)
  useEffect(() => {
    if (!isLive || !flashSale || !isLooping) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      const el = railRef.current;
      if (el && !isPausedRef.current && now >= pauseUntilRef.current) {
        const halfWidth = el.scrollWidth / 2;
        if (halfWidth > 0) {
          carryPxRef.current += AUTO_SCROLL_SPEED_PX_PER_SEC * dt;
          const wholePx = Math.floor(carryPxRef.current);
          if (wholePx >= 1) {
            carryPxRef.current -= wholePx;
            el.scrollLeft += wholePx;
            if (el.scrollLeft >= halfWidth) {
              el.scrollLeft -= halfWidth;
            }
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isLive, flashSale, isLooping]);

  const handleScrollBy = useCallback(
    (direction: -1 | 1) => {
      const el = railRef.current;
      if (!el) return;

      const stepDistance = Math.max(240, Math.round(el.clientWidth * 0.65));
      pauseUntilRef.current = performance.now() + ARROW_PAUSE_MS;

      if (isLooping) {
        const halfWidth = el.scrollWidth / 2;
        if (direction === -1 && el.scrollLeft < stepDistance) {
          el.scrollLeft += halfWidth;
        } else if (direction === 1 && el.scrollLeft + el.clientWidth + stepDistance > el.scrollWidth) {
          el.scrollLeft -= halfWidth;
        }
      }

      el.scrollBy({ left: direction * stepDistance, behavior: 'smooth' });
    },
    [isLooping]
  );

  if (!isLive || !flashSale) return null;

  const displayBooks = isLooping ? [...saleBooks, ...saleBooks] : saleBooks;

  // Dynamic "Red Zone" urgency shift when under 1 hour remaining
  const isRedZone = remainingSeconds > 0 && remainingSeconds < 3600;

  const handleQuickAdd = (e: MouseEvent<HTMLButtonElement>, book: Book) => {
    e.preventDefault();
    e.stopPropagation();
    addToCart({
      ...book,
      price: book.price,
      originalPrice: book.price,
      discountPercent: 0,
      quantity: 1,
    });
    setAddedIds((prev) => ({ ...prev, [book.id]: true }));
    success('Added flash deal to cart', {
      label: 'View cart',
      onClick: () => navigate('/cart'),
    });
    setTimeout(() => {
      setAddedIds((prev) => ({ ...prev, [book.id]: false }));
    }, 1800);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={`relative overflow-hidden rounded-3xl bg-[#090b10] text-white border shadow-[0_20px_50px_-20px_rgba(9,11,16,0.55)] p-5 sm:p-7 ${
        isRedZone ? 'border-[#F40009]/45' : 'border-white/10'
      }`}
    >
      {/* Ambient Cinematic Glows */}
      <div
        aria-hidden="true"
        className="absolute -top-24 -left-16 w-80 h-80 rounded-full opacity-30 blur-3xl pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(244,0,9,0.6) 0%, rgba(244,0,9,0.12) 50%, transparent 75%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-28 -right-16 w-96 h-96 rounded-full opacity-25 blur-3xl pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(30,144,255,0.55) 0%, rgba(30,144,255,0.1) 55%, transparent 75%)',
        }}
      />

      {/* ── Top Split Header: Campaign Copy + Segmented Digital Countdown ── */}
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-5 border-b border-white/10">
        <div className="space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F40009] text-white text-[11px] font-bold uppercase tracking-wider shadow-[0_0_20px_rgba(244,0,9,0.45)]">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
              <Zap className="w-3 h-3 fill-white" />
              <span>{isRedZone ? 'Ending Soon' : 'Flash Sale Live'}</span>
            </span>

            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-white text-xs font-bold backdrop-blur-sm">
              Save {flashSale.discountPercent}%
            </span>

            {saleBooks.length > 0 && (
              <span className="text-xs text-slate-400 font-medium">
                {saleBooks.length} {saleBooks.length === 1 ? 'title' : 'titles'} discounted
              </span>
            )}
          </div>

          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white font-display leading-tight">
            {flashSale.title || 'Flash Sale'}
          </h2>

          {flashSale.description && (
            <p className="text-xs sm:text-sm text-slate-300/90 max-w-xl leading-relaxed">
              {flashSale.description}
            </p>
          )}
        </div>

        {/* High-Contrast Segmented Digital Countdown + Primary CTA */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div
            className={`flex items-center gap-1.5 px-3 py-2 rounded-2xl backdrop-blur-md border ${
              isRedZone
                ? 'bg-[#F40009]/15 border-[#F40009]/45'
                : 'bg-white/5 border-white/10'
            }`}
            aria-label={`Ends in ${countdown.hours} hours, ${countdown.minutes} minutes, ${countdown.seconds} seconds`}
          >
            {[
              { value: countdown.hours, label: 'HRS' },
              { value: countdown.minutes, label: 'MIN' },
              { value: countdown.seconds, label: 'SEC', accent: true },
            ].map((unit, idx) => (
              <div key={unit.label} className="flex items-center gap-1.5">
                {idx > 0 && (
                  <span className="text-white/40 font-mono font-bold text-sm animate-pulse">:</span>
                )}
                <div
                  className={`min-w-[44px] px-2 py-1.5 rounded-xl text-center border ${
                    unit.accent || isRedZone
                      ? 'bg-[#F40009]/20 border-[#F40009]/40'
                      : 'bg-black/50 border-white/10'
                  }`}
                >
                  <span
                    className={`block font-mono text-base sm:text-lg font-extrabold leading-none tabular-nums ${
                      unit.accent || isRedZone ? 'text-[#ff5c63]' : 'text-white'
                    }`}
                  >
                    {unit.value}
                  </span>
                  <span className="block text-[9px] font-bold tracking-widest text-slate-400 mt-1">
                    {unit.label}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <Link
            to="/library"
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[46px] rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs sm:text-sm font-bold transition-all shadow-[0_8px_24px_rgba(30,144,255,0.4)] active:scale-[0.98]"
          >
            <span>Claim Deals</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* ── Interactive Flash Deal Cards Rail (Animated Horizontal Rail + Left/Right Arrows) ── */}
      {saleBooks.length > 0 ? (
        <div
          className="relative z-10 mt-5 group/flash-rail"
          onMouseEnter={() => {
            isPausedRef.current = true;
          }}
          onMouseLeave={() => {
            isPausedRef.current = false;
          }}
          onFocusCapture={() => {
            isPausedRef.current = true;
          }}
          onBlurCapture={() => {
            isPausedRef.current = false;
          }}
          onTouchStart={() => {
            isPausedRef.current = true;
          }}
          onTouchEnd={() => {
            isPausedRef.current = false;
            pauseUntilRef.current = performance.now() + 1200;
          }}
        >
          {/* Edge Fade Gradients when horizontally scrollable */}
          {isLooping && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-14 z-10 bg-gradient-to-r from-[#090b10] via-[#090b10]/70 to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-14 z-10 bg-gradient-to-l from-[#090b10] via-[#090b10]/70 to-transparent"
              />
            </>
          )}

          {/* Left Scroll Arrow */}
          {saleBooks.length > 1 && (
            <button
              type="button"
              onClick={() => handleScrollBy(-1)}
              aria-label="Scroll flash sale products left"
              className="absolute left-1.5 sm:left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#090b10]/85 hover:bg-[#1E90FF] text-white border border-white/20 hover:border-[#1E90FF] backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.55)] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          <div
            ref={railRef}
            className="flex gap-3.5 sm:gap-4 overflow-x-auto pb-1.5 px-1 overscroll-x-contain"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {displayBooks.map((book, idx) => {
              const flashPricing = getDiscountedPrice(book);
              const salePrice = flashPricing
                ? flashPricing.salePrice
                : Math.max(1, Math.round(book.price * (1 - (flashSale.discountPercent || 20) / 100)));
              const originalPrice = flashPricing ? flashPricing.originalPrice : book.price;
              const pct = flashPricing ? flashPricing.discountPercent : flashSale.discountPercent;
              const isAdded = Boolean(addedIds[book.id]);
              const isDuplicate = isLooping && idx >= saleBooks.length;

              return (
                <motion.div
                  key={`${book.id}-${isDuplicate ? 'clone' : 'orig'}`}
                  aria-hidden={isDuplicate ? true : undefined}
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    duration: 0.35,
                    delay: Math.min((idx % saleBooks.length) * 0.05, 0.3),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="flex-shrink-0 w-[156px] sm:w-[178px]"
                >
                  <Link
                    to={getBookPath(book)}
                    tabIndex={isDuplicate ? -1 : undefined}
                    onClick={() => book.id && recordBookClick(book.id)}
                    className="group h-full rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 hover:border-white/25 overflow-hidden transition-all duration-200 hover:-translate-y-1 flex flex-col backdrop-blur-sm"
                  >
                    <div className="relative aspect-[3/4] bg-black/40 overflow-hidden">
                      <img
                        src={resolveCoverUrl(book.coverImage, 480)}
                        srcSet={buildCoverSrcSet(book.coverImage, [320, 480, 640])}
                        sizes="180px"
                        alt={`${book.title} by ${book.author}`}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = DEFAULT_BOOK_COVER;
                        }}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#F40009] text-white text-[10px] font-extrabold shadow-sm">
                        -{pct}%
                      </span>
                    </div>

                    <div className="p-3 flex flex-col flex-1">
                      <h3 className="text-xs sm:text-[13px] font-bold text-white line-clamp-2 leading-snug font-display group-hover:text-[#60a5fa] transition-colors">
                        {book.title}
                      </h3>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {book.author}
                      </p>

                      <div className="mt-auto pt-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
                          <span className="text-xs sm:text-sm font-extrabold text-white">
                            {formatPrice(salePrice)}
                          </span>
                          {originalPrice > salePrice && (
                            <span className="text-[11px] font-semibold text-[#F40009] line-through">
                              {formatPrice(originalPrice)}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          tabIndex={isDuplicate ? -1 : undefined}
                          onClick={(e) => handleQuickAdd(e, book)}
                          aria-label={isAdded ? 'Added to cart' : `Add ${book.title} to cart`}
                          className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-all cursor-pointer active:scale-95 ${
                            isAdded
                              ? 'bg-[#16a34a] text-white'
                              : 'bg-white text-[#090b10] hover:bg-[#1E90FF] hover:text-white'
                          }`}
                        >
                          {isAdded ? (
                            <Check className="w-4 h-4 stroke-[2.5]" />
                          ) : (
                            <Plus className="w-4 h-4 stroke-[2.5]" />
                          )}
                        </button>
                      </div>
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>

          {/* Right Scroll Arrow */}
          {saleBooks.length > 1 && (
            <button
              type="button"
              onClick={() => handleScrollBy(1)}
              aria-label="Scroll flash sale products right"
              className="absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#090b10]/85 hover:bg-[#1E90FF] text-white border border-white/20 hover:border-[#1E90FF] backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.55)] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
        </div>
      ) : (
        <p className="relative z-10 mt-4 text-xs sm:text-sm text-slate-300">
          {flashSale.discountPercent}% instant discount applies automatically on qualifying titles at checkout.
        </p>
      )}
    </motion.section>
  );
}
