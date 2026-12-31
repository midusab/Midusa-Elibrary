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
          ? 'shadow-[0_24px_64px_-12px_rgba(244,0,9,0.65),0_0_36px_rgba(255,214,0,0.3)]'
          : 'shadow-[0_24px_60px_-14px_rgba(244,0,9,0.48),0_10px_32px_-10px_rgba(255,214,0,0.28)]'
      }`}
    >
      {/* Animated Conic Red / Yellow / Black Neon Rim */}
      <div
        aria-hidden="true"
        className={`flash-border-spinner pointer-events-none ${
          isRedZone ? 'flash-border-spinner-urgent' : ''
        }`}
      />

      <section className="relative overflow-hidden rounded-[12px] bg-[#060608] text-white">
        {/* Animated Red / Yellow / Black Racing Hazard Top Trim */}
        <div aria-hidden="true" className="flash-hazard-stripe h-1.5 w-full opacity-95" />

        <div className="relative p-5 sm:p-7">
          {/* Comic Halftone Dot Matrix on Pitch-Black Canvas */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-[0.18] pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(rgba(255,214,0,0.5) 1px, transparent 1px)',
              backgroundSize: '16px 16px',
              maskImage:
                'radial-gradient(ellipse 90% 80% at 50% 30%, black 20%, transparent 100%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 90% 80% at 50% 30%, black 20%, transparent 100%)',
            }}
          />

          {/* High-Energy Pulsing Red & Electric Yellow Plasma Glows */}
          <div
            aria-hidden="true"
            className="flash-orb-animate absolute -top-24 -left-16 w-[26rem] h-[26rem] rounded-full blur-3xl pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(244,0,9,0.8) 0%, rgba(244,0,9,0.25) 45%, transparent 72%)',
            }}
          />
          <div
            aria-hidden="true"
            className="flash-orb-animate absolute -top-24 left-1/2 -translate-x-1/2 w-[30rem] h-64 rounded-full blur-3xl pointer-events-none"
            style={{
              animationDelay: '1.6s',
              background:
                'radial-gradient(circle, rgba(255,214,0,0.34) 0%, rgba(255,140,0,0.14) 50%, transparent 75%)',
            }}
          />
          <div
            aria-hidden="true"
            className="flash-orb-animate absolute -bottom-28 -right-12 w-[26rem] h-[26rem] rounded-full blur-3xl pointer-events-none"
            style={{
              animationDelay: '2.6s',
              background:
                'radial-gradient(circle, rgba(255,214,0,0.45) 0%, rgba(244,0,9,0.3) 48%, transparent 74%)',
            }}
          />

          {/* Periodic Diagonal Gold-White Foil Flash Sheen */}
          <div
            aria-hidden="true"
            className="flash-sheen-beam pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-[#FFEE58]/[0.14] to-transparent"
          />

          {/* Awesome Red, Yellow & Black Electric Lightning & Burst SVG Backdrop */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 420"
            fill="none"
            preserveAspectRatio="xMidYMid slice"
            className="pointer-events-none absolute inset-0 w-full h-full select-none"
          >
            <defs>
              <linearGradient id="flashBoltGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFF9C4" />
                <stop offset="45%" stopColor="#FFD600" />
                <stop offset="100%" stopColor="#F40009" />
              </linearGradient>
              <linearGradient id="flashBoltCrimson" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFD600" />
                <stop offset="45%" stopColor="#FF3B00" />
                <stop offset="100%" stopColor="#F40009" />
              </linearGradient>
              <linearGradient id="flashRayGold" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(255,214,0,0)" />
                <stop offset="50%" stopColor="rgba(255,214,0,0.6)" />
                <stop offset="100%" stopColor="rgba(244,0,9,0)" />
              </linearGradient>
              <linearGradient id="flashRayRed" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(244,0,9,0)" />
                <stop offset="50%" stopColor="rgba(244,0,9,0.65)" />
                <stop offset="100%" stopColor="rgba(255,214,0,0)" />
              </linearGradient>
            </defs>

            {/* Dynamic Comic / Racing Diagonal Speed Beams */}
            <path d="M-40 130 L360 20" stroke="url(#flashRayGold)" strokeWidth="3" strokeLinecap="round" opacity="0.75" />
            <path d="M40 185 L430 80" stroke="url(#flashRayRed)" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
            <path d="M740 355 L1230 215" stroke="url(#flashRayGold)" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
            <path d="M820 115 L1240 5" stroke="url(#flashRayRed)" strokeWidth="2" strokeLinecap="round" opacity="0.65" />

            {/* Subtle Geometric Red/Yellow Burst Ring Behind Center */}
            <circle
              cx="650"
              cy="95"
              r="115"
              stroke="url(#flashBoltGold)"
              strokeOpacity="0.14"
              strokeWidth="1.5"
              strokeDasharray="10 8"
            />

            {/* Hero Electric Lightning Bolt (Center-Right) */}
            <g className="flash-bolt-animate" style={{ transformOrigin: '645px 105px' }}>
              <path
                d="M674 -14 L592 110 L646 110 L612 222 L724 82 L666 82 L702 -14 Z"
                fill="url(#flashBoltGold)"
                fillOpacity="0.28"
                stroke="#FFD600"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </g>

            {/* Left Fiery Lightning Bolt */}
            <g className="flash-bolt-animate" style={{ transformOrigin: '115px 82px', animationDelay: '1.3s' }}>
              <path
                d="M128 6 L88 70 L116 70 L98 128 L154 56 L124 56 L142 6 Z"
                fill="url(#flashBoltCrimson)"
                fillOpacity="0.26"
                stroke="#F40009"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </g>

            {/* Far-Right Electric Gold Bolt */}
            <g className="flash-bolt-animate" style={{ transformOrigin: '1095px 96px', animationDelay: '0.6s' }}>
              <path
                d="M1116 10 L1068 88 L1100 88 L1080 154 L1146 70 L1112 70 L1134 10 Z"
                fill="url(#flashBoltGold)"
                fillOpacity="0.24"
                stroke="#FFD600"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </g>

            {/* Twinkling Gold & Red-Hot Sparkle Stars */}
            <g className="flash-sparkle-1" style={{ transformOrigin: '492px 50px' }}>
              <path
                d="M492 34 L496 46 L508 50 L496 54 L492 66 L488 54 L476 50 L488 46 Z"
                fill="#FFD600"
              />
            </g>
            <g className="flash-sparkle-2" style={{ transformOrigin: '838px 44px' }}>
              <path
                d="M838 32 L841 41 L850 44 L841 47 L838 56 L835 47 L826 44 L835 41 Z"
                fill="#F40009"
              />
            </g>
            <g className="flash-sparkle-3" style={{ transformOrigin: '308px 142px' }}>
              <path
                d="M308 133 L310.5 139.5 L317 142 L310.5 144.5 L308 151 L305.5 144.5 L299 142 L305.5 139.5 Z"
                fill="#FFEE58"
              />
            </g>
          </svg>

          {/* ── Top Split Header: Red/Yellow/Black Emblem + Copy + Neon Countdown ── */}
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-5 border-b border-[#FFD600]/20">
            <div className="flex items-start gap-3.5 sm:gap-4">
              {/* High-Contrast Yellow/Red/Black Lightning Shield Graphic */}
              <div className="relative hidden sm:flex flex-shrink-0 items-center justify-center w-16 h-16 -rotate-3 rounded-2xl bg-gradient-to-br from-[#FFD600] via-[#FF9900] to-[#F40009] p-[2.5px] shadow-[0_0_32px_rgba(244,0,9,0.7),0_0_18px_rgba(255,214,0,0.55)]">
                <div className="w-full h-full rounded-[13px] bg-[#08080a] flex flex-col items-center justify-center relative overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="flash-cta-sheen pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-[#FFEE58]/40 to-transparent"
                  />
                  <Zap className="w-5 h-5 text-[#FFD600] fill-[#FFD600] drop-shadow-[0_0_10px_rgba(255,214,0,0.95)]" />
                  <span className="text-xs font-black tracking-tight text-[#FFD600] leading-none mt-0.5">
                    -{flashSale.discountPercent}%
                  </span>
                </div>
                {/* Live Corner Pulse */}
                <span aria-hidden="true" className="absolute -top-1.5 -right-1.5 flex h-4 w-4">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#F40009] opacity-85" />
                  <span className="relative inline-flex rounded-full h-4 w-4 bg-[#FFD600] border-2 border-[#060608]" />
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F40009] text-white text-[11px] font-black uppercase tracking-wider shadow-[0_0_24px_rgba(244,0,9,0.8)] ring-1 ring-[#FFD600]/60">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FFD600] animate-ping" />
                    <Zap className="w-3.5 h-3.5 fill-[#FFD600] text-[#FFD600]" />
                    <span>{isRedZone ? 'Ending Soon' : 'Flash Sale Live'}</span>
                  </span>

                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FFD600] text-[#060608] text-xs font-black uppercase tracking-wide shadow-[0_0_20px_rgba(255,214,0,0.45)]">
                    <span>SAVE {flashSale.discountPercent}%</span>
                  </span>
                </div>

                <h2 className="text-2xl sm:text-3xl font-black tracking-tight font-display leading-tight flash-title-gradient drop-shadow-[0_2px_18px_rgba(244,0,9,0.45)]">
                  {flashSale.title || 'Flash Sale'}
                </h2>

                {flashSale.description && (
                  <p className="text-xs sm:text-sm text-zinc-200/90 max-w-xl leading-relaxed">
                    {flashSale.description}
                  </p>
                )}
              </div>
            </div>

            {/* High-Contrast Black/Red/Yellow Countdown + Electric Yellow CTA */}
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              <div
                className={`inline-flex items-center justify-center gap-1.5 h-[46px] px-3.5 rounded-full backdrop-blur-md border ${
                  isRedZone
                    ? 'bg-[#F40009]/25 border-[#F40009] shadow-[0_0_26px_rgba(244,0,9,0.6)]'
                    : 'bg-[#0c0c10]/90 border-[#FFD600]/35 shadow-[0_0_22px_rgba(255,214,0,0.18)]'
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
                      <span className="text-[#F40009] font-mono font-black text-xs animate-pulse">:</span>
                    )}
                    <div
                      className={`inline-flex items-baseline gap-0.5 px-2.5 py-1 rounded-full border ${
                        unit.accent || isRedZone
                          ? 'bg-[#F40009]/30 border-[#F40009]/80 shadow-[0_0_12px_rgba(244,0,9,0.55)]'
                          : 'bg-black border-[#FFD600]/25'
                      }`}
                    >
                      <span
                        className={`font-mono text-xs sm:text-sm font-black leading-none tabular-nums ${
                          unit.accent || isRedZone ? 'text-[#FFD600]' : 'text-white'
                        }`}
                      >
                        {unit.value}
                      </span>
                      <span className="text-[10px] font-bold uppercase text-zinc-400 leading-none">
                        {unit.label}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <Link
                to="/library"
                className="relative overflow-hidden inline-flex items-center justify-center gap-2 px-5 h-[46px] rounded-full bg-gradient-to-r from-[#FFD600] via-[#FFEE58] to-[#FFB300] hover:from-[#FFEE58] hover:to-[#FFD600] text-[#060608] text-xs sm:text-sm font-black uppercase tracking-wide transition-all shadow-[0_0_26px_rgba(255,214,0,0.55),0_8px_20px_rgba(244,0,9,0.35)] hover:shadow-[0_0_34px_rgba(255,214,0,0.85)] ring-1 ring-white/50 active:scale-[0.98]"
              >
                <span
                  aria-hidden="true"
                  className="flash-cta-sheen pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/65 to-transparent"
                />
                <span className="relative z-10">Claim Deals</span>
                <ArrowRight className="relative z-10 w-4 h-4 stroke-[2.75]" />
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
                    className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-14 z-10 bg-gradient-to-r from-[#060608] via-[#060608]/80 to-transparent"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-14 z-10 bg-gradient-to-l from-[#060608] via-[#060608]/80 to-transparent"
                  />
                </>
              )}

              {/* Left Scroll Arrow */}
              {saleBooks.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleScrollBy(-1)}
                  aria-label="Scroll flash sale products left"
                  className="absolute left-1.5 sm:left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#060608]/95 hover:bg-[#FFD600] text-[#FFD600] hover:text-[#060608] border border-[#FFD600]/45 hover:border-[#FFD600] backdrop-blur-md shadow-[0_6px_22px_rgba(0,0,0,0.8)] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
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
                        className="group h-full rounded-2xl bg-[#111115]/90 hover:bg-[#17171c] border border-white/12 hover:border-[#FFD600] hover:shadow-[0_12px_30px_-8px_rgba(244,0,9,0.6),0_0_18px_rgba(255,214,0,0.3)] overflow-hidden transition-all duration-200 hover:-translate-y-1.5 flex flex-col backdrop-blur-md"
                      >
                        <div className="relative aspect-[3/4] bg-black overflow-hidden">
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
                          <span className="absolute top-2 left-2 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#F40009] text-white text-[10px] font-black shadow-[0_0_14px_rgba(244,0,9,0.85)] ring-1 ring-[#FFD600]/80">
                            <Zap className="w-2.5 h-2.5 fill-[#FFD600] text-[#FFD600]" />
                            -{pct}%
                          </span>
                        </div>

                        <div className="p-3 flex flex-col flex-1">
                          <h3 className="text-xs sm:text-[13px] font-bold text-white line-clamp-2 leading-snug font-display group-hover:text-[#FFD600] transition-colors">
                            {book.title}
                          </h3>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {book.author}
                          </p>

                          <div className="mt-auto pt-2.5 flex items-center justify-between gap-2">
                            <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
                              <span className="text-xs sm:text-sm font-black text-[#FFD600]">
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
                                  ? 'bg-[#16a34a] text-white shadow-[0_0_14px_rgba(22,163,74,0.65)]'
                                  : 'bg-[#FFD600] text-[#060608] hover:bg-[#F40009] hover:text-white shadow-[0_0_14px_rgba(255,214,0,0.4)]'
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
                  className="absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#060608]/95 hover:bg-[#FFD600] text-[#FFD600] hover:text-[#060608] border border-[#FFD600]/45 hover:border-[#FFD600] backdrop-blur-md shadow-[0_6px_22px_rgba(0,0,0,0.8)] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5 stroke-[2.5]" />
                </button>
              )}
            </div>
          ) : (
            <p className="relative z-10 mt-4 text-xs sm:text-sm text-zinc-200">
              {flashSale.discountPercent}% instant discount applies automatically on qualifying titles at checkout.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
