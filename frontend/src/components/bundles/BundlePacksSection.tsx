import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Package, ShoppingCart, Check, BookOpen } from 'lucide-react';
import { getBundles } from '../../services/api';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { useCurrency } from '../../context/CurrencyContext';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';

export default function BundlePacksSection({ className = '' }) {
  const [bundles, setBundles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [addedIds, setAddedIds] = useState({});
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

  const handleAddBundle = (bundle) => {
    addToCart({
      id: bundle.id,
      bundleId: bundle.id,
      isBundle: true,
      title: bundle.title,
      author: `${bundle.books.length} eBooks Bundle`,
      category: bundle.category || 'Bundle Pack',
      coverImage: bundle.books[0]?.coverImage || '',
      price: bundle.bundlePrice,
      originalPrice: bundle.totalIndividualPrice,
      discount: bundle.discountPercent,
      discountPercent: bundle.discountPercent,
      books: bundle.books,
    });
    setAddedIds((prev) => ({ ...prev, [bundle.id]: true }));
    success('Bundle added to cart', {
      label: 'View cart',
      onClick: () => navigate('/cart'),
    });
    setTimeout(() => {
      setAddedIds((prev) => ({ ...prev, [bundle.id]: false }));
    }, 1800);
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
        {/* Clean Google Play Books Section Header */}
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-8 h-8 rounded-full bg-[#E8F3FF] text-[#1E90FF] flex items-center justify-center flex-shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg sm:text-[21px] font-semibold text-[#202124] tracking-tight font-display">
              Curated bundles
            </h2>
            <p className="text-xs text-[#64748b]">
              Save more by unlocking multi-book collections in one M-PESA checkout
            </p>
          </div>
        </div>

        {/* Clean Material 3 Bundles Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {bundles.map((bundle) => {
            const isAdded = Boolean(addedIds[bundle.id]);
            const previewBooks = (bundle.books || []).slice(0, 3);

            return (
              <div
                key={bundle.id}
                className="bg-white border border-[#dadce0] hover:border-[#1E90FF]/50 rounded-2xl p-4 flex flex-col justify-between transition-all hover:shadow-[0_4px_12px_rgba(60,64,67,0.1)]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#E8F3FF] text-[#1063B0] text-[11px] font-medium truncate">
                      {bundle.category}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#16a34a]/12 text-[#16a34a] text-[11px] font-semibold">
                      Save {bundle.discountPercent}%
                    </span>
                  </div>

                  {/* Calm Tonal Cover Tray */}
                  <div className="relative h-32 mb-3.5 rounded-xl bg-[#f8f9fa] border border-[#e8eaed] overflow-hidden flex items-center justify-center gap-2.5 px-3 py-2.5">
                    {previewBooks.map((bk, i) => (
                      <Link
                        key={bk.id || i}
                        to={getBookPath(bk)}
                        title={bk.title}
                        className="relative h-24 aspect-[3/4] rounded-lg overflow-hidden shadow-sm border border-[#dadce0] transition-transform duration-200 hover:-translate-y-1 flex-shrink-0"
                      >
                        <img
                          src={resolveCoverUrl(bk.coverImage)}
                          alt={bk.title}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = DEFAULT_BOOK_COVER;
                          }}
                          className="w-full h-full object-cover"
                        />
                      </Link>
                    ))}
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-white/95 border border-[#dadce0] text-[#202124] text-[10px] font-semibold flex items-center gap-1">
                      <BookOpen className="w-3 h-3 text-[#1E90FF]" />
                      {bundle.books.length} books
                    </span>
                  </div>

                  <h3 className="text-sm sm:text-base font-semibold text-[#202124] leading-snug mb-1 font-display">
                    {bundle.title}
                  </h3>
                  {bundle.description && (
                    <p className="text-xs text-[#64748b] line-clamp-2 mb-3 leading-relaxed">
                      {bundle.description}
                    </p>
                  )}

                  <ul className="space-y-1 mb-3.5 bg-[#f8f9fa] rounded-xl p-2.5 border border-[#e8eaed]">
                    {bundle.books.slice(0, 4).map((bk) => (
                      <li key={bk.id} className="text-[11px] text-[#3c4043] flex items-center justify-between gap-2">
                        <Link to={getBookPath(bk)} className="truncate hover:text-[#1E90FF] font-medium">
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

                <div className="pt-3 border-t border-[#e8eaed] flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-base font-bold text-[#202124] font-display">
                        {formatPrice(bundle.bundlePrice)}
                      </span>
                      {bundle.totalIndividualPrice > bundle.bundlePrice && (
                        <span className="text-xs text-[#64748b] line-through">
                          {formatPrice(bundle.totalIndividualPrice)}
                        </span>
                      )}
                    </div>
                    {bundle.savings > 0 && (
                      <span className="text-[11px] font-medium text-[#16a34a]">
                        Save {formatPrice(bundle.savings)}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleAddBundle(bundle)}
                    className={`px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                      isAdded
                        ? 'bg-[#16a34a] text-white'
                        : 'bg-[#1E90FF] hover:bg-[#167CD9] text-white'
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>Added</span>
                      </>
                    ) : (
                      <>
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Get bundle</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
}
