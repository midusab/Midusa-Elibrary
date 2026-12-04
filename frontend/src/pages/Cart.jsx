import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FiShoppingCart, FiTrash2, FiPlus, FiMinus, FiArrowLeft, FiShield } from 'react-icons/fi';
import Button from '../components/ui/Button';
import Breadcrumb from '../components/common/Breadcrumb';
import SEO from '../components/seo/SEO';
import { useCart } from '../context/CartContext';
import { useFlashSale } from '../context/FlashSaleContext';
import { quoteOrder } from '../services/api';
import { formatPrice } from '../utils/currency';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../utils/imageUrl';
import { getBookPath } from '../utils/seo';

export default function Cart() {
  const { cart, removeFromCart, updateQuantity, clearCart, syncCartPrices, cartCount } = useCart();
  const { getDiscountedPrice } = useFlashSale();

  // Keep cart prices synchronized with backend behavior-based & bundle pricing
  const cartBookKey = cart
    .map((i) => `${i.isBundle ? 'B' : 'K'}:${i.bundleId || i.id}:${i.quantity || 1}`)
    .join(',');
  useEffect(() => {
    if (!cartBookKey) return;
    let active = true;
    const items = cartBookKey.split(',').filter(Boolean).map((entry) => {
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

  // Compute effective price per item using live flash-sale data (not applied to already-discounted bundles)
  function getEffectivePrice(item) {
    if (item.isBundle) return item.price || 0;
    const flash = getDiscountedPrice(item);
    return flash ? flash.salePrice : (item.price || 0);
  }

  // Recompute total using current live prices
  const liveTotal = cart.reduce((sum, item) => sum + getEffectivePrice(item) * (item.quantity || 1), 0);

  const handleRemoveFromCart = (bookId) => {
    removeFromCart(bookId);
  };

  const handleClearCart = () => {
    clearCart();
  };

  if (cart.length === 0) {
    return (
      <div className="min-h-[75vh] py-12 sm:py-20 flex items-center justify-center">
        <SEO title="Your Cart is Empty | MidusaElibrary" noindex={true} />
        <div className="max-w-md mx-auto px-4 text-center liquid-glass specular-sheen p-8 rounded-3xl border border-white/80 shadow-lg">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#1E90FF] flex items-center justify-center mx-auto mb-4 border border-blue-100">
            <FiShoppingCart className="w-7 h-7" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mb-2">
            Your Cart is Empty
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mb-6">
            Explore our curated collection across Self Development, Psychology, Finance, and Christianity.
          </p>
          <Link to="/library">
            <Button size="md" className="px-6 text-xs sm:text-sm font-semibold rounded-xl">
              Browse Library
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-8 sm:py-12">
      <SEO title={`Shopping Cart (${cartCount}) | MidusaElibrary`} noindex={true} />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <Breadcrumb
              items={[
                { label: 'Library', to: '/library' },
                { label: 'Shopping Cart' }
              ]}
            />
            <Link to="/library" className="inline-flex items-center text-xs font-semibold text-slate-400 hover:text-[#1E90FF] transition-colors group">
              <FiArrowLeft className="mr-1 h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span>Continue Browsing</span>
            </Link>
          </div>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Shopping Cart ({cartCount} {cartCount === 1 ? 'book' : 'books'})
            </h1>
            <button
              onClick={handleClearCart}
              className="text-xs font-semibold text-slate-400 hover:text-[#F40009] transition-colors"
            >
              Clear Cart
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Cart Items List */}
          <div className="lg:col-span-8 space-y-3.5">
            {cart.map((item) => (
              <div
                key={item.id}
                className="p-3.5 sm:p-5 bg-white border border-slate-200/80 rounded-2xl shadow-sm flex flex-col sm:flex-row gap-3.5 sm:gap-4 items-start sm:items-center justify-between w-full overflow-hidden"
              >
                <div className="flex gap-3 sm:gap-3.5 items-start sm:items-center min-w-0 w-full flex-1">
                  {item.isBundle ? (
                    <div className="flex-shrink-0">
                      <img
                        src={resolveCoverUrl(item.coverImage)}
                        alt={`${item.title} bundle cover`}
                        width="80"
                        height="112"
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = DEFAULT_BOOK_COVER;
                        }}
                        className="w-16 h-22 sm:w-20 sm:h-28 object-cover rounded-xl bg-slate-100 border border-slate-100 flex-shrink-0"
                      />
                    </div>
                  ) : (
                    <Link to={getBookPath(item)} className="flex-shrink-0">
                      <img
                        src={resolveCoverUrl(item.coverImage)}
                        alt={`${item.title} eBook cover`}
                        width="80"
                        height="112"
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = DEFAULT_BOOK_COVER;
                        }}
                        className="w-16 h-22 sm:w-20 sm:h-28 object-cover rounded-xl bg-slate-100 border border-slate-100 flex-shrink-0"
                      />
                    </Link>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                      <span className="text-[10px] font-semibold text-primary truncate">
                        {item.category}
                      </span>
                      {item.isBundle && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-[#F40009] text-[9px] font-black uppercase tracking-wider border border-rose-100">
                          Bundle Pack · {item.books?.length || 0} Books
                        </span>
                      )}
                    </div>
                    {item.isBundle ? (
                      <h3 className="font-bold text-xs sm:text-sm text-slate-900 line-clamp-2 break-words leading-snug mb-1">
                        {item.title}
                      </h3>
                    ) : (
                      <Link to={getBookPath(item)} className="block min-w-0 group">
                        <h3 className="font-bold text-xs sm:text-sm text-slate-900 line-clamp-2 break-words leading-snug group-hover:text-primary transition-colors mb-1">
                          {item.title}
                        </h3>
                      </Link>
                    )}
                    <p className="text-[11px] text-slate-500 mb-1.5 truncate">By {item.author}</p>
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {formatPrice(getEffectivePrice(item))}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-3 sm:gap-4 pt-3 sm:pt-0 border-t sm:border-0 border-slate-100 flex-shrink-0">
                  {/* Quantity controls */}
                  <div className="flex items-center gap-2 border border-slate-200 rounded-xl px-2 py-1 bg-slate-50/50 flex-shrink-0">
                    <button
                      onClick={() => updateQuantity(item.id, item.quantity - 1)}
                      className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                      aria-label="Decrease quantity"
                    >
                      <FiMinus className="w-3 h-3" />
                    </button>
                    <span className="text-xs font-bold text-slate-800 w-5 text-center">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateQuantity(item.id, item.quantity + 1)}
                      className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                      aria-label="Increase quantity"
                    >
                      <FiPlus className="w-3 h-3" />
                    </button>
                  </div>

                  <span className="text-xs sm:text-sm font-extrabold text-slate-900 min-w-[70px] sm:min-w-[80px] text-right flex-shrink-0">
                    {formatPrice(getEffectivePrice(item) * item.quantity)}
                  </span>

                  <button
                    onClick={() => handleRemoveFromCart(item.id)}
                    className="p-1.5 text-slate-400 hover:text-[#F40009] transition-colors rounded-lg hover:bg-red-50 cursor-pointer flex-shrink-0"
                    title="Remove item"
                    aria-label="Remove item"
                  >
                    <FiTrash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Cart Summary Column */}
          <div className="lg:col-span-4 sticky top-24">
            <div className="p-6 bg-white border border-slate-200/80 rounded-2xl shadow-sm">
              <h2 className="text-base font-bold text-slate-900 mb-4 pb-3 border-b border-slate-100">
                Order Summary
              </h2>

              <div className="space-y-2.5 text-xs mb-6">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal ({cartCount} items)</span>
                  <span className="font-semibold text-slate-800">{formatPrice(liveTotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Delivery Method</span>
                  <span className="font-semibold text-emerald-600">Instant Digital (Free)</span>
                </div>
                <div className="border-t border-slate-100 pt-3 flex justify-between items-baseline">
                  <span className="text-sm font-bold text-slate-900">Total</span>
                  <span className="text-xl font-extrabold text-slate-900">
                    {formatPrice(liveTotal)}
                  </span>
                </div>
              </div>

              <Link to="/checkout" className="block w-full">
                <Button size="md" className="w-full py-3 text-sm font-semibold shadow-sm">
                  Proceed to Checkout ({formatPrice(liveTotal)})
                </Button>
              </Link>

              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <FiShield className="text-emerald-500 w-3.5 h-3.5" />
                <span>Instant access sent directly to your account</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
