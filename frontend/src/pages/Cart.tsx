import { useEffect, useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Check,
} from 'lucide-react';
import Button from '../components/ui/Button';
import Breadcrumb from '../components/common/Breadcrumb';
import SEO from '../components/seo/SEO';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useFlashSale } from '../context/FlashSaleContext';
import { useToast } from '../context/ToastContext';
import { quoteOrder, getBooks } from '../services/api';
import { useCurrency } from '../context/CurrencyContext';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../utils/imageUrl';
import { getBookPath } from '../utils/seo';
import type { Book, CartItem, FlashPricing } from '../types';

export default function Cart() {
  const {
    cart,
    addToCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    syncCartPrices,
    cartCount,
  } = useCart();
  const { isAuthenticated, openAuthModal } = useAuth();
  const navigate = useNavigate();
  const { getDiscountedPrice } = useFlashSale();
  const { success, info } = useToast();
  const { formatPrice } = useCurrency();

  const [catalogBooks, setCatalogBooks] = useState<Book[]>([]);
  const [recentlyAddedIds, setRecentlyAddedIds] = useState<Record<string, boolean>>({});

  // Sync cart prices with live backend pricing & bundles
  const cartBookKey = (cart as CartItem[])
    .map((i) => `${i.isBundle ? 'B' : 'K'}:${i.bundleId || i.id}:${i.quantity || 1}`)
    .join(',');

  useEffect(() => {
    if (!cartBookKey) return;
    let active = true;
    const items = cartBookKey
      .split(',')
      .filter(Boolean)
      .map((entry) => {
        const [kind, id, qty] = entry.split(':');
        return kind === 'B'
          ? { bundleId: id, isBundle: true, quantity: Number(qty) || 1 }
          : { bookId: id, quantity: Number(qty) || 1 };
      });
    quoteOrder(items)
      .then((q) => {
        if (active && q?.items) syncCartPrices(q.items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cartBookKey, syncCartPrices]);

  // Fetch compact catalog for smart recommendations
  useEffect(() => {
    let active = true;
    getBooks({ limit: 60, compact: true })
      .then((res) => {
        if (active && Array.isArray(res?.books)) {
          setCatalogBooks(res.books);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const resolveFlash = getDiscountedPrice as ((b: CartItem) => FlashPricing | null) | undefined;

  function getEffectivePrice(item: CartItem): number {
    if (item.isBundle) return item.price || 0;
    const flash = resolveFlash ? resolveFlash(item) : null;
    return flash ? flash.salePrice : item.effectivePrice || item.price || 0;
  }

  const cartItems = cart as CartItem[];
  const liveTotal = cartItems.reduce(
    (sum, item) => sum + getEffectivePrice(item) * (item.quantity || 1),
    0
  );

  // Smart recommendations: prioritize same categories as items in cart, exclude items already in cart
  const recommendations = useMemo(() => {
    if (catalogBooks.length === 0) return [];
    const inCartIds = new Set(cartItems.map((i) => String(i.id)));
    const cartCategories = new Set(
      cartItems
        .map((i) => (i.category || '').trim().toLowerCase())
        .filter(Boolean)
    );

    const candidates = catalogBooks.filter((b) => b && !inCartIds.has(String(b.id)));
    const scored = candidates.map((b) => {
      let score = 0;
      const cat = (b.category || '').trim().toLowerCase();
      if (cartCategories.size > 0 && cartCategories.has(cat)) score += 30;
      if (b.bestseller) score += 15;
      if (b.featured) score += 10;
      score += Math.min(8, Number(b.rating) || 0);
      return { book: b, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 4).map((s) => s.book);
  }, [catalogBooks, cartItems]);

  const handleQuickAddRec = (book: Book) => {
    addToCart({
      ...book,
      price: book.price,
      originalPrice: book.price,
      discountPercent: 0,
    });
    setRecentlyAddedIds((prev) => ({ ...prev, [book.id]: true }));
    success('Added to cart');
    setTimeout(() => {
      setRecentlyAddedIds((prev) => ({ ...prev, [book.id]: false }));
    }, 1400);
  };

  const handleRemove = (item: CartItem) => {
    removeFromCart(item.id);
    info('Removed from cart');
  };

  const handleClear = () => {
    clearCart();
    info('Cart cleared');
  };

  // ── Empty Cart State with Minimalist Recommendations ──────────────────────────
  if (cartItems.length === 0) {
    return (
      <div className="min-h-[80vh] bg-white py-12 sm:py-16">
        <SEO title="Your Cart is Empty | MidusaElibrary" noindex={true} />
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-md mx-auto text-center bg-white border border-[#dadce0] rounded-2xl p-8 sm:p-10">
            <div className="w-12 h-12 rounded-full bg-[#E8F3FF] text-[#1E90FF] flex items-center justify-center mx-auto mb-4">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold text-[#202124] mb-2 font-display">
              Your cart is empty
            </h1>
            <p className="text-xs sm:text-sm text-[#64748b] mb-6 leading-relaxed">
              Add eBooks from our library for instant PDF delivery via M-PESA.
            </p>
            <Link to="/library">
              <Button size="md" className="px-6">
                Browse library
              </Button>
            </Link>
          </div>

          {recommendations.length > 0 && (
            <section className="mt-12">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base sm:text-lg font-semibold text-[#202124] font-display flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#1E90FF]" />
                  <span>Popular eBooks</span>
                </h2>
                <Link
                  to="/library"
                  className="text-xs sm:text-sm font-medium text-[#1E90FF] hover:underline inline-flex items-center gap-1"
                >
                  <span>See all</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4">
                {recommendations.map((book) => (
                  <RecommendationCard
                    key={book.id}
                    book={book}
                    added={Boolean(recentlyAddedIds[book.id])}
                    onAdd={() => handleQuickAddRec(book)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white py-8 sm:py-12">
      <SEO title={`Shopping Cart (${cartCount}) | MidusaElibrary`} noindex={true} />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Minimalist Header */}
        <div className="mb-6 sm:mb-8">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <Breadcrumb
              items={[
                { label: 'Library', to: '/library' },
                { label: 'Cart' },
              ]}
            />
            <Link
              to="/library"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748b] hover:text-[#1E90FF] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Continue browsing</span>
            </Link>
          </div>

          <div className="flex items-baseline justify-between gap-4">
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#202124] tracking-tight font-display">
              Cart{' '}
              <span className="text-base sm:text-lg font-normal text-[#64748b]">
                ({cartCount} {cartCount === 1 ? 'item' : 'items'})
              </span>
            </h1>
            <button
              type="button"
              onClick={handleClear}
              className="text-xs font-medium text-[#64748b] hover:text-[#dc2626] transition-colors cursor-pointer"
            >
              Clear all
            </button>
          </div>
        </div>

        {/* Main 2-Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Clean Unified Cart Items Panel */}
          <div className="lg:col-span-8">
            <div className="bg-white border border-[#dadce0] rounded-2xl divide-y divide-[#e8eaed] overflow-hidden">
              {cartItems.map((item) => {
                const unitPrice = getEffectivePrice(item);
                const lineTotal = unitPrice * (item.quantity || 1);

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between"
                  >
                    <div className="flex gap-3.5 items-start sm:items-center min-w-0 flex-1 w-full">
                      {item.isBundle ? (
                        <img
                          src={resolveCoverUrl(item.coverImage)}
                          alt={`${item.title} bundle cover`}
                          width={64}
                          height={88}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = DEFAULT_BOOK_COVER;
                          }}
                          className="w-16 h-22 object-cover rounded-xl bg-[#f8f9fa] border border-[#e2e8f0] flex-shrink-0"
                        />
                      ) : (
                        <Link to={getBookPath(item)} className="flex-shrink-0">
                          <img
                            src={resolveCoverUrl(item.coverImage)}
                            alt={`${item.title} eBook cover`}
                            width={64}
                            height={88}
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = DEFAULT_BOOK_COVER;
                            }}
                            className="w-16 h-22 object-cover rounded-xl bg-[#f8f9fa] border border-[#e2e8f0] flex-shrink-0 hover:opacity-90 transition-opacity"
                          />
                        </Link>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap mb-0.5">
                          {item.category && (
                            <span className="text-[11px] font-medium text-[#1E90FF]">
                              {item.category}
                            </span>
                          )}
                          {item.isBundle && (
                            <span className="px-2 py-0.5 rounded-full bg-[#E8F3FF] text-[#1063B0] text-[10px] font-semibold">
                              Bundle · {item.books?.length || 0} books
                            </span>
                          )}
                        </div>

                        {item.isBundle ? (
                          <h3 className="font-semibold text-sm text-[#202124] line-clamp-2 leading-snug font-display">
                            {item.title}
                          </h3>
                        ) : (
                          <Link to={getBookPath(item)} className="group block">
                            <h3 className="font-semibold text-sm text-[#202124] group-hover:text-[#1E90FF] transition-colors line-clamp-2 leading-snug font-display">
                              {item.title}
                            </h3>
                          </Link>
                        )}

                        {item.author && (
                          <p className="text-xs text-[#64748b] mt-0.5 truncate">{item.author}</p>
                        )}
                        <p className="text-xs font-medium text-[#202124] mt-1.5">
                          {formatPrice(unitPrice)}
                        </p>
                      </div>
                    </div>

                    {/* Quantity Stepper + Subtotal + Remove */}
                    <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-4 pt-3 sm:pt-0 border-t sm:border-0 border-[#f1f3f4] flex-shrink-0">
                      <div className="inline-flex items-center border border-[#dadce0] rounded-full bg-white px-1 py-0.5">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, (item.quantity || 1) - 1)}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[#5f6368] hover:bg-[#f1f3f4] hover:text-[#202124] transition-colors cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs font-semibold text-[#202124] w-7 text-center">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, (item.quantity || 1) + 1)}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[#5f6368] hover:bg-[#f1f3f4] hover:text-[#202124] transition-colors cursor-pointer"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <span className="text-sm font-semibold text-[#202124] min-w-[74px] text-right">
                        {formatPrice(lineTotal)}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleRemove(item)}
                        className="p-2 rounded-full text-[#64748b] hover:text-[#dc2626] hover:bg-[#dc2626]/10 transition-colors cursor-pointer"
                        title="Remove item"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Minimalist Sticky Summary */}
          <div className="lg:col-span-4 lg:sticky lg:top-24">
            <div className="p-6 bg-white border border-[#dadce0] rounded-2xl">
              <h2 className="text-base font-semibold text-[#202124] mb-4 font-display">
                Order summary
              </h2>

              <div className="space-y-3 text-xs sm:text-sm mb-6">
                <div className="flex justify-between text-[#64748b]">
                  <span>
                    Subtotal ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                  </span>
                  <span className="font-medium text-[#202124]">{formatPrice(liveTotal)}</span>
                </div>
                <div className="flex justify-between text-[#64748b]">
                  <span>Digital delivery</span>
                  <span className="font-medium text-[#16a34a]">Free · Instant PDF</span>
                </div>
                <div className="border-t border-[#e8eaed] pt-3.5 flex justify-between items-baseline">
                  <span className="text-sm font-semibold text-[#202124]">Total</span>
                  <span className="text-xl font-bold text-[#202124] font-display">
                    {formatPrice(liveTotal)}
                  </span>
                </div>
              </div>

              {isAuthenticated ? (
                <Link to="/checkout" className="block w-full">
                  <Button size="md" className="w-full py-3 text-sm font-semibold gap-2">
                    <span>Continue to checkout</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              ) : (
                <div className="space-y-2">
                  <Button
                    type="button"
                    size="md"
                    onClick={() => openAuthModal({ redirectPath: '/checkout', reason: 'checkout' })}
                    className="w-full py-3 text-sm font-semibold gap-2"
                  >
                    <span>Sign in to checkout</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                  <p className="text-[11px] text-center text-[#64748b] leading-relaxed">
                    Sign in with Google to get <span className="font-semibold text-[#202124]">My Library</span> access to your purchased books.
                  </p>
                </div>
              )}

              <div className="mt-4 pt-4 border-t border-[#e8eaed] flex items-center justify-center gap-1.5 text-xs text-[#64748b]">
                <ShieldCheck className="w-4 h-4 text-[#16a34a] flex-shrink-0" />
                <span>Verified M-PESA checkout · Instant access</span>
              </div>
            </div>
          </div>
        </div>

        {/* Smart Recommendations Strip */}
        {recommendations.length > 0 && (
          <section className="mt-12 pt-8 border-t border-[#e8eaed]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-[#202124] font-display flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#1E90FF]" />
                  <span>Recommended for you</span>
                </h2>
                <p className="text-xs text-[#64748b] mt-0.5">
                  Readers who picked these titles also added
                </p>
              </div>
              <Link
                to="/library"
                className="text-xs sm:text-sm font-medium text-[#1E90FF] hover:underline inline-flex items-center gap-1"
              >
                <span>Browse more</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4">
              {recommendations.map((book) => (
                <RecommendationCard
                  key={book.id}
                  book={book}
                  added={Boolean(recentlyAddedIds[book.id])}
                  onAdd={() => handleQuickAddRec(book)}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

interface RecommendationCardProps {
  book: Book;
  added: boolean;
  onAdd: () => void;
}

function RecommendationCard({ book, added, onAdd }: RecommendationCardProps) {
  const { formatPrice } = useCurrency();
  return (
    <div className="bg-white border border-[#dadce0] hover:border-[#1E90FF]/50 rounded-2xl p-3 flex flex-col transition-all hover:shadow-[0_4px_12px_rgba(60,64,67,0.1)]">
      <Link to={getBookPath(book)} className="block group">
        <div className="aspect-[3/4] rounded-xl overflow-hidden bg-[#f8f9fa] mb-2.5 border border-[#e8eaed]">
          <img
            src={resolveCoverUrl(book.coverImage)}
            alt={`${book.title} cover`}
            width={180}
            height={240}
            loading="lazy"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = DEFAULT_BOOK_COVER;
            }}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        </div>
        <h3 className="text-xs sm:text-[13px] font-semibold text-[#202124] group-hover:text-[#1E90FF] line-clamp-2 leading-snug min-h-[2.2rem] font-display">
          {book.title}
        </h3>
        <p className="text-[11px] text-[#64748b] truncate mt-0.5">{book.author}</p>
      </Link>

      <div className="mt-auto pt-2.5 flex items-center justify-between gap-2">
        <span className="text-xs sm:text-sm font-semibold text-[#202124]">
          {formatPrice(book.price)}
        </span>
        <button
          type="button"
          onClick={onAdd}
          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
            added
              ? 'bg-[#16a34a] text-white'
              : 'bg-[#E8F3FF] hover:bg-[#1E90FF] text-[#1063B0] hover:text-white'
          }`}
        >
          {added ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>Added</span>
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
