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
    <div
      className={`flash-border-glow animate-fadeIn ${
        isRedZone
          ? 'shadow-[0_22px_60px_-15px_rgba(244,0,9,0.55),0_0_32px_rgba(255,214,0,0.2)]'
          : 'shadow-[0_22px_60px_-15px_rgba(244,0,9,0.4),0_12px_36px_-12px_rgba(30,144,255,0.35)]'
      }`}
    >
      {/* Animated Conic Neon Border Rim */}
      <div
        aria-hidden="true"
        className={`flash-border-spinner pointer-events-none ${
          isRedZone ? 'flash-border-spinner-urgent' : ''
        }`}
      />

      <section className="relative overflow-hidden rounded-[12px] bg-[#070912] text-white p-5 sm:p-7">
        {/* Subtle Halftone / Energy Grid Backdrop */}
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.16] pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
            maskImage:
              'radial-gradient(ellipse 85% 75% at 50% 35%, black 25%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 85% 75% at 50% 35%, black 25%, transparent 100%)',
          }}
        />

        {/* High-Energy Pulsing Plasma Orbs */}
        <div
          aria-hidden="true"
          className="flash-orb-animate absolute -top-24 -left-16 w-96 h-96 rounded-full blur-3xl pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(244,0,9,0.75) 0%, rgba(255,107,0,0.28) 42%, transparent 72%)',
          }}
        />
        <div
          aria-hidden="true"
          className="flash-orb-animate absolute -top-28 left-1/2 -translate-x-1/2 w-[28rem] h-64 rounded-full blur-3xl pointer-events-none"
          style={{
            animationDelay: '1.8s',
            background:
              'radial-gradient(circle, rgba(255,214,0,0.28) 0%, rgba(244,0,9,0.14) 48%, transparent 75%)',
          }}
        />
        <div
          aria-hidden="true"
          className="flash-orb-animate absolute -bottom-28 -right-16 w-[26rem] h-[26rem] rounded-full blur-3xl pointer-events-none"
          style={{
            animationDelay: '2.7s',
            background:
              'radial-gradient(circle, rgba(30,144,255,0.7) 0%, rgba(99,102,241,0.24) 48%, transparent 74%)',
          }}
        />

        {/* Periodic Diagonal Foil Flash Sheen */}
        <div
          aria-hidden="true"
          className="flash-sheen-beam pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/[0.11] to-transparent"
        />

        {/* Flashy Electric Lightning Bolts, Speed Rays & Sparkles SVG Graphic */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 420"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 w-full h-full select-none"
        >
          <defs>
            <linearGradient id="flashBoltMain" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFF59D" />
              <stop offset="48%" stopColor="#FFD600" />
              <stop offset="100%" stopColor="#F40009" />
            </linearGradient>
            <linearGradient id="flashBoltBlue" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E0F2FE" />
              <stop offset="50%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#1E90FF" />
            </linearGradient>
            <linearGradient id="flashRay" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(255,214,0,0)" />
              <stop offset="50%" stopColor="rgba(255,214,0,0.45)" />
              <stop offset="100%" stopColor="rgba(244,0,9,0)" />
            </linearGradient>
            <linearGradient id="flashRayBlue" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(30,144,255,0)" />
              <stop offset="50%" stopColor="rgba(56,189,248,0.4)" />
              <stop offset="100%" stopColor="rgba(30,144,255,0)" />
            </linearGradient>
          </defs>

          {/* Diagonal Speed Streaks */}
          <path d="M-40 125 L340 25" stroke="url(#flashRay)" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
          <path d="M80 180 L420 90" stroke="url(#flashRay)" strokeWidth="1.5" strokeLinecap="round" opacity="0.45" />
          <path d="M760 350 L1220 220" stroke="url(#flashRayBlue)" strokeWidth="2.5" strokeLinecap="round" opacity="0.65" />
          <path d="M840 110 L1240 10" stroke="url(#flashRay)" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />

          {/* Hero Electric Lightning Bolt (Right-Center Backdrop) */}
          <g className="flash-bolt-animate" style={{ transformOrigin: '640px 105px' }}>
            <path
              d="M668 -12 L592 108 L644 108 L612 214 L718 82 L662 82 L696 -12 Z"
              fill="url(#flashBoltMain)"
              fillOpacity="0.22"
              stroke="url(#flashBoltMain)"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </g>

          {/* Secondary Electric Bolt (Left Corner Accent) */}
          <g className="flash-bolt-animate" style={{ transformOrigin: '110px 80px', animationDelay: '1.4s' }}>
            <path
              d="M124 8 L88 68 L114 68 L98 122 L150 56 L122 56 L138 8 Z"
              fill="url(#flashBoltMain)"
              fillOpacity="0.16"
              stroke="#FFD600"
              strokeOpacity="0.55"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </g>

          {/* Blue Electric Bolt (Far Right Accent) */}
          <g className="flash-bolt-animate" style={{ transformOrigin: '1090px 95px', animationDelay: '0.7s' }}>
            <path
              d="M1112 12 L1068 86 L1098 86 L1080 148 L1142 70 L1110 70 L1130 12 Z"
              fill="url(#flashBoltBlue)"
              fillOpacity="0.2"
              stroke="url(#flashBoltBlue)"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </g>

          {/* Twinkling 4-Point Sparkle Stars */}
          <g className="flash-sparkle-1" style={{ transformOrigin: '495px 52px' }}>
            <path
              d="M495 38 L498.5 48.5 L509 52 L498.5 55.5 L495 66 L491.5 55.5 L481 52 L491.5 48.5 Z"
              fill="#FFE680"
            />
          </g>
          <g className="flash-sparkle-2" style={{ transformOrigin: '835px 46px' }}>
            <path
              d="M835 35 L837.8 43.2 L846 46 L837.8 48.8 L835 57 L832.2 48.8 L824 46 L832.2 43.2 Z"
              fill="#7DD3FC"
            />
          </g>
          <g className="flash-sparkle-3" style={{ transformOrigin: '310px 145px' }}>
            <path
              d="M310 137 L312 143 L318 145 L312 147 L310 153 L308 147 L302 145 L308 143 Z"
              fill="#FFFFFF"
            />
          </g>
        </svg>

        {/* ── Top Split Header: Flashy Emblem + Campaign Copy + Neon Countdown ── */}
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-5 border-b border-white/15">
          <div className="flex items-start gap-3.5 sm:gap-4">
            {/* Electrified Discount Emblem Graphic */}
            <div className="relative hidden sm:flex flex-shrink-0 items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[#F40009] via-[#FF5500] to-[#FFD600] p-[2px] shadow-[0_0_28px_rgba(244,0,9,0.65),0_0_16px_rgba(255,214,0,0.45)]">
              <div className="w-full h-full rounded-[14px] bg-[#0b0e18]/90 flex flex-col items-center justify-center relative overflow-hidden">
                <div
                  aria-hidden="true"
                  className="flash-cta-sheen pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                />
                <Zap className="w-5 h-5 text-[#FFD600] fill-[#FFD600] drop-shadow-[0_0_10px_rgba(255,214,0,0.95)]" />
                <span className="text-[11px] font-black tracking-tight text-white leading-none mt-0.5">
                  -{flashSale.discountPercent}%
                </span>
              </div>
              {/* Corner Starburst Ping */}
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 flex h-3.5 w-3.5"
              >
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FFD600] opacity-80" />
                <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-[#FFD600] border-2 border-[#070912]" />
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#F40009] via-[#FF2A36] to-[#FF6B00] text-white text-[11px] font-extrabold uppercase tracking-wider shadow-[0_0_24px_rgba(244,0,9,0.7)] ring-1 ring-white/25">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FFD600] animate-ping" />
                  <Zap className="w-3.5 h-3.5 fill-[#FFD600] text-[#FFD600]" />
                  <span>{isRedZone ? 'Ending Soon' : 'Flash Sale Live'}</span>
                </span>

                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FFD600]/15 border border-[#FFD600]/50 text-[#FFE680] text-xs font-extrabold backdrop-blur-sm shadow-[0_0_18px_rgba(255,214,0,0.22)]">
                  <span>UP TO {flashSale.discountPercent}% OFF</span>
                </span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-black tracking-tight font-display leading-tight flash-title-gradient drop-shadow-[0_2px_18px_rgba(244,0,9,0.3)]">
                {flashSale.title || 'Flash Sale'}
              </h2>

              {flashSale.description && (
                <p className="text-xs sm:text-sm text-slate-200/90 max-w-xl leading-relaxed">
                  {flashSale.description}
                </p>
              )}
            </div>
          </div>

          {/* High-Contrast Neon Digital Countdown + Shimmering Primary CTA */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <div
              className={`inline-flex items-center justify-center gap-1.5 h-[46px] px-3.5 rounded-full backdrop-blur-md border ${
                isRedZone
                  ? 'bg-[#F40009]/20 border-[#F40009]/70 shadow-[0_0_24px_rgba(244,0,9,0.45)]'
                  : 'bg-white/[0.07] border-white/20 shadow-[0_0_24px_rgba(30,144,255,0.2)]'
              }`}
              aria-label={`Ends in ${countdown.hours} hours, ${countdown.minutes} minutes, ${countdown.seconds} seconds`}
            >
              {[
                { value: countdown.hours, label: 'h' },
                { value: countdown.minutes, label: 'm' },
                { value: countdown.seconds, label: 's', accent: true },
              ].map((unit, idx) => (
                <div key={unit.label} className="flex items-center gap-1.5">
                  {idx > 0 && (
                    <span className="text-[#FFD600] font-mono font-black text-xs animate-pulse">:</span>
                  )}
                  <div
                    className={`inline-flex items-baseline gap-0.5 px-2.5 py-1 rounded-full border ${
                      unit.accent || isRedZone
                        ? 'bg-gradient-to-b from-[#F40009]/35 to-[#F40009]/15 border-[#F40009]/65 shadow-[0_0_12px_rgba(244,0,9,0.45)]'
                        : 'bg-black/60 border-white/15'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs sm:text-sm font-black leading-none tabular-nums ${
                        unit.accent || isRedZone ? 'text-[#FFE680]' : 'text-white'
                      }`}
                    >
                      {unit.value}
                    </span>
                    <span className="text-[10px] font-bold uppercase text-slate-300 leading-none">
                      {unit.label}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <Link
              to="/library"
              className="relative overflow-hidden inline-flex items-center justify-center gap-2 px-5 h-[46px] rounded-full bg-gradient-to-r from-[#1E90FF] via-[#2563EB] to-[#1E90FF] hover:from-[#38BDF8] hover:to-[#1E90FF] text-white text-xs sm:text-sm font-extrabold tracking-wide transition-all shadow-[0_0_26px_rgba(30,144,255,0.6),0_8px_20px_rgba(0,0,0,0.4)] hover:shadow-[0_0_34px_rgba(56,189,248,0.8)] ring-1 ring-white/25 active:scale-[0.98]"
            >
              <span
                aria-hidden="true"
                className="flash-cta-sheen pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent"
              />
              <span className="relative z-10">Claim Deals</span>
              <ArrowRight className="relative z-10 w-4 h-4" />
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
                  className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-14 z-10 bg-gradient-to-r from-[#070912] via-[#070912]/75 to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-14 z-10 bg-gradient-to-l from-[#070912] via-[#070912]/75 to-transparent"
                />
              </>
            )}

            {/* Left Scroll Arrow */}
            {saleBooks.length > 1 && (
              <button
                type="button"
                onClick={() => handleScrollBy(-1)}
                aria-label="Scroll flash sale products left"
                className="absolute left-1.5 sm:left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#070912]/90 hover:bg-[#F40009] text-white border border-white/25 hover:border-[#FFD600] backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.65)] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer"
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
                  <div
                    key={`${book.id}-${isDuplicate ? 'clone' : 'orig'}`}
                    aria-hidden={isDuplicate ? true : undefined}
                    className="flex-shrink-0 w-[156px] sm:w-[178px]"
                  >
                    <Link
                      to={getBookPath(book)}
                      tabIndex={isDuplicate ? -1 : undefined}
                      onClick={() => book.id && recordBookClick(book.id)}
                      className="group h-full rounded-2xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/15 hover:border-[#FFD600]/65 hover:shadow-[0_10px_28px_-8px_rgba(244,0,9,0.55),0_0_16px_rgba(255,214,0,0.2)] overflow-hidden transition-all duration-200 hover:-translate-y-1.5 flex flex-col backdrop-blur-md"
                    >
                      <div className="relative aspect-[3/4] bg-black/45 overflow-hidden">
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
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.06]"
                        />
                        <span className="absolute top-2 left-2 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#F40009] to-[#FF5500] text-white text-[10px] font-black shadow-[0_0_14px_rgba(244,0,9,0.75)] ring-1 ring-[#FFD600]/50">
                          <Zap className="w-2.5 h-2.5 fill-[#FFD600] text-[#FFD600]" />
                          -{pct}%
                        </span>
                      </div>

                      <div className="p-3 flex flex-col flex-1">
                        <h3 className="text-xs sm:text-[13px] font-bold text-white line-clamp-2 leading-snug font-display group-hover:text-[#FFE680] transition-colors">
                          {book.title}
                        </h3>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {book.author}
                        </p>

                        <div className="mt-auto pt-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
                            <span className="text-xs sm:text-sm font-black text-white">
                              {formatPrice(salePrice)}
                            </span>
                            {originalPrice > salePrice && (
                              <span className="text-[11px] font-semibold text-[#ff5c63] line-through">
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
                                ? 'bg-[#16a34a] text-white shadow-[0_0_14px_rgba(22,163,74,0.65)]'
                                : 'bg-gradient-to-br from-white to-slate-100 text-[#070912] hover:from-[#FFD600] hover:to-[#FF6B00] hover:text-[#070912] shadow-[0_0_12px_rgba(255,255,255,0.2)]'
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
                className="absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#070912]/90 hover:bg-[#F40009] text-white border border-white/25 hover:border-[#FFD600] backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.65)] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        ) : (
          <p className="relative z-10 mt-4 text-xs sm:text-sm text-slate-200">
            {flashSale.discountPercent}% instant discount applies automatically on qualifying titles at checkout.
          </p>
        )}
      </section>
    </div>
  );
}
