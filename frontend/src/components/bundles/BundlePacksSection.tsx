import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Package, ShoppingCart, Check, BookOpen, Flame } from 'lucide-react';
import { getBundles } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { useCurrency } from '../../context/CurrencyContext';
import { resolveCoverUrl, buildCoverSrcSet, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';

export default function BundlePacksSection({ className = '' }) {
  const [bundles, setBundles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const { isAuthenticated, openAuthModal } = useAuth();
  const { addToCart } = useCart();
  const { success } = useToast();
  const { formatPrice } = useCurrency();
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    getBundles()
      .then((data) => {
        if (mounted) setBundles(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (mounted) setBundles([]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading || bundles.length === 0) return null;

  const buildBundleCartItem = (bundle: any) => ({
    id: bundle.id,
    bundleId: bundle.id,
    isBundle: true,
    title: bundle.title,
    author: `${bundle.books.length} eBooks Bundle`,
    category: bundle.category || 'Value Pack',
    coverImage: bundle.books[0]?.coverImage || '',
    price: bundle.bundlePrice,
    originalPrice: bundle.totalIndividualPrice,
    discount: bundle.discountPercent,
    discountPercent: bundle.discountPercent,
    books: bundle.books,
  });

  const handleAddBundle = (bundle: any) => {
    addToCart(buildBundleCartItem(bundle));
    setAddedIds((prev) => ({ ...prev, [bundle.id]: true }));
    success('Bundle added to cart', {
      label: 'View cart',
      onClick: () => navigate('/cart'),
    });
    setTimeout(() => {
      setAddedIds((prev) => ({ ...prev, [bundle.id]: false }));
    }, 1800);
  };

  // 1-Tap Instant Bundle Checkout (requires sign-in for permanent Library access)
  const handleInstantBuyBundle = (bundle: any) => {
    addToCart(buildBundleCartItem(bundle));
    if (!isAuthenticated) {
      openAuthModal({ redirectPath: '/checkout', reason: 'checkout' });
      return;
    }
    navigate('/checkout');
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-20px' }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className={`py-3 ${className}`}
    >
      <div className="max-w-[1440px] mx-auto">
        {/* Balanced Urgency Section Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#F40009]/10 text-[#F40009] flex items-center justify-center flex-shrink-0">
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-[21px] font-bold text-[#202124] tracking-tight font-display">
                  Value bundles
                </h2>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F40009]/10 text-[#F40009] text-[10px] sm:text-[11px] font-bold uppercase tracking-wide">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F40009] animate-pulse" />
                  <span>Limited offer</span>
                </span>
              </div>
              <p className="text-xs text-[#64748b] mt-0.5">
                Unlock multi-book packs together in one instant M-PESA checkout and pay less per book
              </p>
            </div>
          </div>
        </div>

        {/* Balanced Graphic Bundles Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {bundles.map((bundle) => {
            const isAdded = Boolean(addedIds[bundle.id]);
            const previewBooks = (bundle.books || []).slice(0, 3);

            return (
              <div
                key={bundle.id}
                className="group relative bg-white border border-[#e2e8f0] hover:border-[#F40009]/40 rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:shadow-[0_10px_28px_-10px_rgba(244,0,9,0.14),0_4px_12px_rgba(15,23,42,0.06)] hover:-translate-y-0.5"
              >
                {/* Thin Balanced Top Accent Bar */}
                <div
                  aria-hidden="true"
                  className="h-[3px] w-full bg-gradient-to-r from-[#F40009] via-[#F40009]/80 to-[#1E90FF]"
                />

                <div className="p-4 flex flex-col flex-1 justify-between">
                  <div>
                    {/* Category & Coca-Cola Red Discount Pill */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#f1f3f4] text-[#3c4043] text-[11px] font-semibold truncate">
                        {bundle.category}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F40009] text-white text-[11px] font-bold shadow-[0_2px_10px_rgba(244,0,9,0.28)] flex-shrink-0">
                        <Flame className="w-3 h-3 fill-white" />
                        <span>Save {bundle.discountPercent}%</span>
                      </span>
                    </div>

                    {/* Sleek Dark Graphic Fanned-Cover Stage with Subtle Red Ambient Halo */}
                    <div className="relative h-36 mb-3.5 rounded-xl bg-[#0b0e14] overflow-hidden flex items-center justify-center px-3 py-3 border border-black/10">
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none opacity-65"
                        style={{
                          background:
                            'radial-gradient(circle at 50% 65%, rgba(244,0,9,0.28) 0%, rgba(30,144,255,0.12) 48%, transparent 78%)',
                        }}
                      />

                      <div className="relative z-10 flex items-center justify-center -space-x-2.5 sm:-space-x-2">
                        {previewBooks.map((bk: any, i: number) => {
                          const isCenter = previewBooks.length === 3 && i === 1;
                          const angleClass =
                            previewBooks.length === 3
                              ? i === 0
                                ? '-rotate-6 translate-y-1'
                                : i === 2
                                ? 'rotate-6 translate-y-1'
                                : 'z-20 scale-105 -translate-y-0.5'
                              : previewBooks.length === 2
                              ? i === 0
                                ? '-rotate-3'
                                : 'rotate-3'
                              : '';

                          return (
                            <Link
                              key={bk.id || i}
                              to={getBookPath(bk)}
                              title={bk.title}
                              className={`relative aspect-[3/4] rounded-lg overflow-hidden ring-1 ring-white/25 shadow-[0_10px_22px_rgba(0,0,0,0.6)] transition-transform duration-300 group-hover:scale-[1.03] flex-shrink-0 ${
                                isCenter ? 'h-[108px]' : 'h-[94px]'
                              } ${angleClass}`}
                            >
                              <img
                                src={resolveCoverUrl(bk.coverImage, 360)}
                                srcSet={buildCoverSrcSet(bk.coverImage, [240, 360, 480])}
                                sizes="100px"
                                alt={bk.title}
                                loading="lazy"
                                decoding="async"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = DEFAULT_BOOK_COVER;
                                }}
                                className="w-full h-full object-cover"
                              />
                            </Link>
                          );
                        })}
                      </div>

                      <span className="absolute bottom-2 right-2 z-20 px-2.5 py-0.5 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-white text-[10px] font-semibold flex items-center gap-1">
                        <BookOpen className="w-3 h-3 text-[#60a5fa]" />
                        {bundle.books.length} books
                      </span>
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-[#202124] leading-snug mb-1 font-display">
                      {bundle.title}
                    </h3>
                    {bundle.description && (
                      <p className="text-xs text-[#64748b] line-clamp-2 mb-3 leading-relaxed">
                        {bundle.description}
                      </p>
                    )}

                    {/* Included Titles Breakdown */}
                    <ul className="space-y-1 mb-3.5 bg-[#f8f9fa] rounded-xl p-2.5 border border-[#eef2f6]">
                      {bundle.books.slice(0, 4).map((bk: any) => (
                        <li
                          key={bk.id}
                          className="text-[11px] text-[#3c4043] flex items-center justify-between gap-2"
                        >
                          <Link
                            to={getBookPath(bk)}
                            className="truncate hover:text-[#1E90FF] font-medium"
                          >
                            · {bk.title}
                          </Link>
                          <span className="text-[10px] text-[#64748b] flex-shrink-0">
                            {formatPrice(bk.price)}
                          </span>
                        </li>
                      ))}
                      {bundle.books.length > 4 && (
                        <li className="text-[10px] text-[#64748b] font-medium pl-2">
                          +{bundle.books.length - 4} more
                        </li>
                      )}
                    </ul>
                  </div>

                  {/* Price + Coca-Cola Red Urgency CTA */}
                  <div className="pt-3 border-t border-[#e8eaed] flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-base sm:text-lg font-extrabold text-[#202124] font-display">
                          {formatPrice(bundle.bundlePrice)}
                        </span>
                        {bundle.totalIndividualPrice > bundle.bundlePrice && (
                          <span className="text-xs font-semibold text-[#F40009] line-through">
                            {formatPrice(bundle.totalIndividualPrice)}
                          </span>
                        )}
                      </div>
                      {bundle.savings > 0 && (
                        <span className="text-[11px] font-semibold text-[#16a34a] block">
                          You save {formatPrice(bundle.savings)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => handleAddBundle(bundle)}
                        aria-label={isAdded ? 'Added bundle to cart' : 'Add bundle to cart'}
                        title={isAdded ? 'Added to cart' : 'Add to cart'}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                          isAdded
                            ? 'bg-[#16a34a] text-white'
                            : 'bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#202124]'
                        }`}
                      >
                        {isAdded ? (
                          <Check className="w-4 h-4 stroke-[2.5]" />
                        ) : (
                          <ShoppingCart className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleInstantBuyBundle(bundle)}
                        className="px-4 py-2 min-h-[38px] rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 bg-[#F40009] hover:bg-[#D60008] text-white shadow-[0_4px_14px_rgba(244,0,9,0.28)] active:scale-95"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Claim Pack</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
}
