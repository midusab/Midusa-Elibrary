import { useState, useRef, useEffect, useCallback, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
    <section
      className={`relative overflow-hidden rounded-[12px] bg-gradient-to-br from-[#D90416] via-[#E50914] to-[#B0000A] text-white border shadow-[0_18px_42px_-16px_rgba(180,0,10,0.45)] animate-fadeIn ${
        isRedZone ? 'border-[#00A651]/80 ring-2 ring-[#F40009]/30' : 'border-[#B0000A]/60'
      }`}
    >
      {/* Crisp Designer Color-Block Top Ribbon (Green + White Trim) */}
      <div aria-hidden="true" className="relative z-20 flex h-2 w-full">
        <div className="w-[62%] bg-[#00A651]" />
        <div className="w-[10%] bg-white" />
        <div className="w-[28%] bg-[#008F44]" />
      </div>

      {/* Editorial Inner Poster Hairline Frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-2.5 top-4 rounded-[8px] border border-white/20 z-10"
      />

      {/* Hand-Crafted Graphic Design Vector Composition (Swiss Color-Blocking, Halftone & Geometric Ribbons) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 420"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 w-full h-full select-none"
      >
        <defs>
          <pattern id="flashDesignerDots" width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.35" fill="#FFFFFF" fillOpacity="0.16" />
          </pattern>
          <linearGradient id="flashGreenRibbon" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#00C460" />
            <stop offset="100%" stopColor="#008C44" />
          </linearGradient>
        </defs>

        {/* Soft Editorial Halftone Dot Field */}
        <rect x="0" y="0" width="460" height="220" fill="url(#flashDesignerDots)" />
        <rect x="780" y="180" width="420" height="240" fill="url(#flashDesignerDots)" />

        {/* Architectural Deep-Crimson Tone Block (Left Depth) */}
        <path d="M0 0 L420 0 L280 420 L0 420 Z" fill="#990008" fillOpacity="0.34" />

        {/* Bold Diagonal Emerald-Green & Crisp-White Graphic Ribbons (Right Editorial Accent) */}
        <path d="M975 -20 L1125 -20 L920 440 L770 440 Z" fill="url(#flashGreenRibbon)" fillOpacity="0.32" />
        <path d="M1070 -20 L1088 -20 L883 440 L865 440 Z" fill="#FFFFFF" fillOpacity="0.22" />
        <path d="M1110 -20 L1220 -20 L1220 185 L1035 440 L960 440 Z" fill="#00A651" fillOpacity="0.22" />

        {/* Crisp Concentric Graphic Rings Behind Headline Area */}
        <circle cx="105" cy="115" r="145" stroke="#FFFFFF" strokeOpacity="0.1" strokeWidth="1.5" />
        <circle cx="105" cy="115" r="108" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1" strokeDasharray="6 6" />

        {/* Crisp Minimalist Graphic Accent Marks */}
        <path d="M510 42 L538 42 M524 28 L524 56" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="562" cy="42" r="4" fill="#00A651" stroke="#FFFFFF" strokeWidth="1.5" />
        <circle cx="848" cy="54" r="5" fill="#FFFFFF" fillOpacity="0.3" />
      </svg>

      <div className="relative z-10 p-5 sm:p-7">
        {/* ── Top Split Header: Die-Cut Starburst Seal + Editorial Copy + Flip Countdown & Green CTA ── */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-5 border-b border-white/25">
          <div className="flex items-center gap-4 sm:gap-5">
            {/* Hand-Crafted Die-Cut Scalloped Discount Seal (White + Green + Red) */}
            <div className="flash-seal-float relative hidden sm:flex flex-shrink-0 items-center justify-center w-[76px] h-[76px] select-none">
              <svg
                viewBox="0 0 100 100"
                className="w-full h-full drop-shadow-[0_6px_0_rgba(105,0,8,0.34)]"
                aria-hidden="true"
              >
                {/* 16-Point Scalloped Sticker Seal */}
                <path
                  d="M50 2 L57.5 11.2 L68.4 6.6 L71.8 17.9 L83.9 17.5 L82.9 29.3 L94.3 33.4 L88.9 43.9 L98 51.8 L88.9 59.7 L94.3 70.2 L82.9 74.3 L83.9 86.1 L71.8 85.7 L68.4 97 L57.5 92.4 L50 100 L42.5 92.4 L31.6 97 L28.2 85.7 L16.1 86.1 L17.1 74.3 L5.7 70.2 L11.1 59.7 L2 51.8 L11.1 43.9 L5.7 33.4 L17.1 29.3 L16.1 17.5 L28.2 17.9 L31.6 6.6 L42.5 11.2 Z"
                  fill="#FFFFFF"
                />
                <circle
                  cx="50"
                  cy="51"
                  r="36"
                  fill="none"
                  stroke="#00A651"
                  strokeWidth="2.5"
                  strokeDasharray="4 3"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pt-0.5">
                <span className="text-[19px] font-black tracking-tighter text-[#D90416] leading-none font-display">
                  -{flashSale.discountPercent}%
                </span>
                <span className="mt-0.5 px-1.5 py-[1px] rounded-full bg-[#00A651] text-[9px] font-extrabold uppercase tracking-wider text-white leading-tight">
                  OFF
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                {/* Crisp White Live Pill with Emerald Green Status Dot */}
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-[#C8000A] text-[11px] font-extrabold uppercase tracking-wider shadow-[0_3px_0_rgba(110,0,8,0.22)]">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00A651] opacity-80" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[#00A651]" />
                  </span>
                  <Zap className="w-3 h-3 fill-[#D90416] text-[#D90416]" />
                  <span>{isRedZone ? 'Ending Soon' : 'Flash Sale Live'}</span>
                </span>

                {/* Vibrant Emerald Green Savings Tag */}
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#00A651] text-white text-xs font-extrabold uppercase tracking-wide border border-white/80 shadow-[0_3px_0_rgba(0,90,42,0.35)]">
                  Save {flashSale.discountPercent}% Today
                </span>
              </div>

              <h2 className="text-2xl sm:text-[32px] font-black tracking-tight text-white font-display leading-[1.12] drop-shadow-[0_2px_0_rgba(110,0,8,0.35)]">
                {flashSale.title || 'Flash Sale'}
              </h2>

              {flashSale.description && (
                <p className="text-xs sm:text-sm text-white/90 max-w-xl leading-relaxed font-medium">
                  {flashSale.description}
                </p>
              )}
            </div>
          </div>

          {/* Tactile White Flip-Clock Countdown + Bold Emerald Green CTA */}
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/15 backdrop-blur-sm border border-white/30"
              aria-label={`Ends in ${countdown.hours} hours, ${countdown.minutes} minutes, ${countdown.seconds} seconds`}
            >
              <span className="hidden xl:inline-block text-[10px] font-extrabold uppercase tracking-widest text-white/90 pl-1 pr-1">
                Ends in
              </span>
              {[
                { value: countdown.hours, label: 'HRS' },
                { value: countdown.minutes, label: 'MIN' },
                { value: countdown.seconds, label: 'SEC', accent: true },
              ].map((unit, idx) => (
                <div key={unit.label} className="flex items-center gap-1.5">
                  {idx > 0 && (
                    <span className="text-white font-mono font-black text-sm leading-none">:</span>
                  )}
                  <div
                    className={`relative flex flex-col items-center justify-center min-w-[44px] px-2 py-1.5 rounded-lg shadow-[0_3px_0_rgba(105,0,8,0.28)] ${
                      unit.accent
                        ? isRedZone
                          ? 'bg-white text-[#D90416] ring-2 ring-white'
                          : 'bg-[#00A651] text-white border border-white/75'
                        : 'bg-white text-[#111827]'
                    }`}
                  >
                    <span className="font-mono text-sm sm:text-[15px] font-black leading-none tabular-nums">
                      {unit.value}
                    </span>
                    <span
                      className={`text-[8px] font-extrabold tracking-wider leading-none mt-1 ${
                        unit.accent && !isRedZone ? 'text-white/90' : 'text-[#64748b]'
                      }`}
                    >
                      {unit.label}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <Link
              to="/library"
              className="relative overflow-hidden inline-flex items-center justify-center gap-2 px-5 h-[48px] rounded-full bg-[#00A651] hover:bg-[#008F44] text-white text-xs sm:text-sm font-black uppercase tracking-wide border-2 border-white shadow-[0_4px_0_rgba(0,85,40,0.5)] hover:shadow-[0_6px_0_rgba(0,85,40,0.5)] hover:-translate-y-0.5 active:translate-y-0 transition-all"
            >
              <span
                aria-hidden="true"
                className="flash-cta-sheen pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent"
              />
              <span className="relative z-10">Claim Deals</span>
              <ArrowRight className="relative z-10 w-4 h-4 stroke-[2.75]" />
            </Link>
          </div>
        </div>

        {/* ── Crisp White Editorial Deal Cards Rail ── */}
        {saleBooks.length > 0 ? (
          <div
            className="relative mt-5 group/flash-rail"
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
            {/* Subtle Crimson Edge Fade Gradients when horizontally scrollable */}
            {isLooping && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-14 z-10 bg-gradient-to-r from-[#C80211] via-[#C80211]/70 to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-14 z-10 bg-gradient-to-l from-[#B4010B] via-[#B4010B]/70 to-transparent"
                />
              </>
            )}

            {/* Left Scroll Arrow */}
            {saleBooks.length > 1 && (
              <button
                type="button"
                onClick={() => handleScrollBy(-1)}
                aria-label="Scroll flash sale products left"
                className="absolute left-1.5 sm:left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white hover:bg-[#00A651] text-[#D90416] hover:text-white border-2 border-[#D90416]/15 hover:border-white shadow-[0_6px_18px_rgba(90,0,6,0.32)] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
              </button>
            )}

            <div
              ref={railRef}
              className="flex gap-3.5 sm:gap-4 overflow-x-auto pb-2 pt-1 px-1 overscroll-x-contain"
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
                  <div
                    key={`${book.id}-${isDuplicate ? 'clone' : 'orig'}`}
                    aria-hidden={isDuplicate ? true : undefined}
                    className="flex-shrink-0 w-[156px] sm:w-[178px]"
                  >
                    <Link
                      to={getBookPath(book)}
                      tabIndex={isDuplicate ? -1 : undefined}
                      onClick={() => book.id && recordBookClick(book.id)}
                      className="group h-full rounded-xl bg-white border border-white shadow-[0_10px_24px_-8px_rgba(95,0,8,0.38)] hover:shadow-[0_16px_30px_-8px_rgba(70,0,5,0.5)] overflow-hidden transition-all duration-200 hover:-translate-y-1.5 flex flex-col"
                    >
                      <div className="relative aspect-[3/4] bg-[#f8f9fa] overflow-hidden">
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
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
                        />
                        <span className="absolute top-2 left-2 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#D90416] text-white text-[10px] font-black border border-white shadow-sm">
                          -{pct}%
                        </span>
                      </div>

                      <div className="p-3 flex flex-col flex-1 bg-white">
                        <h3 className="text-xs sm:text-[13px] font-bold text-[#111827] line-clamp-2 leading-snug font-display group-hover:text-[#D90416] transition-colors">
                          {book.title}
                        </h3>
                        <p className="text-[11px] text-[#64748b] truncate mt-0.5">
                          {book.author}
                        </p>

                        <div className="mt-auto pt-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
                            <span className="text-xs sm:text-sm font-black text-[#00A651]">
                              {formatPrice(salePrice)}
                            </span>
                            {originalPrice > salePrice && (
                              <span className="text-[11px] font-semibold text-[#D90416]/75 line-through">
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
                                ? 'bg-[#007A3D] text-white shadow-sm'
                                : 'bg-[#00A651] text-white hover:bg-[#D90416] shadow-sm'
                            }`}
                          >
                            {isAdded ? (
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            ) : (
                              <Plus className="w-4 h-4 stroke-[2.75]" />
                            )}
                          </button>
                        </div>
                      </div>
                    </Link>
                  </div>
                );
              })}
            </div>

            {/* Right Scroll Arrow */}
            {saleBooks.length > 1 && (
              <button
                type="button"
                onClick={() => handleScrollBy(1)}
                aria-label="Scroll flash sale products right"
                className="absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white hover:bg-[#00A651] text-[#D90416] hover:text-white border-2 border-[#D90416]/15 hover:border-white shadow-[0_6px_18px_rgba(90,0,6,0.32)] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5 stroke-[2.5]" />
              </button>
            )}
          </div>
        ) : (
          <p className="relative mt-4 text-xs sm:text-sm text-white/95 font-medium">
            {flashSale.discountPercent}% instant discount applies automatically on qualifying titles at checkout.
          </p>
        )}
      </div>
    </section>
  );
}
