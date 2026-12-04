import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Package, ShoppingCart, Check, Sparkles, BookOpen } from 'lucide-react';
import { getBundles } from '../../services/api';
import { useCart } from '../../context/CartContext';
import { formatPrice } from '../../utils/currency';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';

export default function BundlePacksSection({ className = '' }) {
  const [bundles, setBundles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [addedIds, setAddedIds] = useState({});
  const { addToCart } = useCart();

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
    setTimeout(() => {
      setAddedIds((prev) => ({ ...prev, [bundle.id]: false }));
    }, 1800);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-20px' }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className={`py-5 px-4 sm:px-6 liquid-glass specular-sheen rounded-2xl border border-white/75 shadow-sm ${className}`}
    >
      <div className="max-w-[1500px] mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1E90FF] flex items-center justify-center border border-blue-100">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-black leading-tight flex items-center gap-2">
                <span>Value Bundle Packs</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F40009]/10 text-[#F40009] text-[10px] font-black uppercase tracking-wider">
                  <Sparkles className="w-3 h-3" />
                  Save More
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Curated multi-book collections — unlock all included eBooks instantly in one M-Pesa checkout.
              </p>
            </div>
          </div>
        </div>

        {/* Bundles Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {bundles.map((bundle) => {
            const isAdded = Boolean(addedIds[bundle.id]);
            const previewBooks = (bundle.books || []).slice(0, 3);

            return (
              <div
                key={bundle.id}
                className="liquid-glass-card rounded-2xl p-4 flex flex-col justify-between border border-slate-200/70 bg-white/85"
              >
                <div>
                  {/* Top Badges */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1E90FF] text-[10px] font-bold uppercase tracking-wider border border-blue-100 truncate">
                      {bundle.category}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F40009] text-white text-[10px] font-black uppercase tracking-wider shadow-xs">
                      -{bundle.discountPercent}% Bundle
                    </span>
                  </div>

                  {/* Fanned Book Covers Collage */}
                  <div className="relative h-32 mb-3.5 rounded-xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 overflow-hidden flex items-center justify-center gap-2 px-3 py-2.5">
                    {previewBooks.map((bk, i) => (
                      <Link
                        key={bk.id || i}
                        to={getBookPath(bk)}
                        title={bk.title}
                        className="relative h-24 aspect-[3/4] rounded-lg overflow-hidden shadow-lg ring-1 ring-white/25 transition-transform duration-300 hover:scale-105 hover:-translate-y-1 flex-shrink-0"
                        style={{
                          transform:
                            previewBooks.length === 3
                              ? i === 0
                                ? 'rotate(-5deg) translateY(2px)'
                                : i === 2
                                ? 'rotate(5deg) translateY(2px)'
                                : 'scale(1.06)'
                              : undefined
                        }}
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
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-md text-white text-[10px] font-bold border border-white/15 flex items-center gap-1">
                      <BookOpen className="w-3 h-3 text-[#1E90FF]" />
                      {bundle.books.length} Books
                    </span>
                  </div>

                  {/* Title & Description */}
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug mb-1">
                    {bundle.title}
                  </h3>
                  {bundle.description && (
                    <p className="text-xs text-slate-500 line-clamp-2 mb-2.5 leading-relaxed">
                      {bundle.description}
                    </p>
                  )}

                  {/* Included Titles List */}
                  <ul className="space-y-1 mb-3.5 bg-slate-50/80 rounded-xl p-2.5 border border-slate-100">
                    {bundle.books.slice(0, 4).map((bk) => (
                      <li key={bk.id} className="text-[11px] text-slate-700 flex items-center justify-between gap-2">
                        <Link to={getBookPath(bk)} className="truncate hover:text-[#1E90FF] font-medium">
                          • {bk.title}
                        </Link>
                        <span className="text-[10px] text-slate-400 flex-shrink-0">{formatPrice(bk.price)}</span>
                      </li>
                    ))}
                    {bundle.books.length > 4 && (
                      <li className="text-[10px] text-slate-400 font-semibold pl-2">
                        +{bundle.books.length - 4} more book(s)
                      </li>
                    )}
                  </ul>
                </div>

                {/* Price & Add Bundle CTA */}
                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-base sm:text-lg font-black text-slate-900">
                        {formatPrice(bundle.bundlePrice)}
                      </span>
                      {bundle.totalIndividualPrice > bundle.bundlePrice && (
                        <span className="text-xs text-slate-400 line-through">
                          {formatPrice(bundle.totalIndividualPrice)}
                        </span>
                      )}
                    </div>
                    {bundle.savings > 0 && (
                      <span className="text-[10px] font-bold text-[#00A651]">
                        Save {formatPrice(bundle.savings)}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleAddBundle(bundle)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                      isAdded
                        ? 'bg-[#00A651] text-white'
                        : 'bg-black hover:bg-zinc-800 text-white'
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        <span>Added</span>
                      </>
                    ) : (
                      <>
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Get Bundle</span>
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
