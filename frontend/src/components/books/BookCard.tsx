import { useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Star, ShoppingCart, Check, Flame } from 'lucide-react';
import { formatPrice } from '../../utils/currency';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import { useFlashSale } from '../../context/FlashSaleContext';
import { useToast } from '../../context/ToastContext';
import { recordBookClick } from '../../services/api';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';
import type { Book, CartItem, FlashPricing } from '../../types';

export interface BookCardProps {
  book?: Book | null;
  onAddToCart?: ((item: Book & Partial<CartItem>) => void) | ((e: MouseEvent<HTMLButtonElement>, item: Book & Partial<CartItem>) => void);
}

export default function BookCard({ book, onAddToCart }: BookCardProps) {
  const [added, setAdded] = useState(false);
  const navigate = useNavigate();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const { addToCart } = useCart();
  const { isLive, isBookInFlashSale, getDiscountedPrice } = useFlashSale();
  const { success, info } = useToast();

  if (!book) return null;

  const checkFlashSale = isBookInFlashSale as ((id: string) => boolean) | undefined;
  const resolveFlashPrice = getDiscountedPrice as ((b: Book) => FlashPricing | null) | undefined;
  const isFlash = Boolean(isLive && checkFlashSale && checkFlashSale(book.id));
  const flashPricing = isFlash && resolveFlashPrice ? resolveFlashPrice(book) : null;

  const finalPrice = flashPricing ? flashPricing.salePrice : book.price;
  const finalOriginalPrice = flashPricing
    ? flashPricing.originalPrice
    : book.originalPrice || book.price;
  const hasDiscount =
    Boolean(flashPricing) ||
    (Number(book.discountPercent) > 0 && finalOriginalPrice > finalPrice);
  const numericRating = Number(book.rating) || 0;

  const handleAdd = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const itemToAdd: Book & CartItem = {
      ...book,
      price: book.price,
      originalPrice: book.price,
      discountPercent: 0,
      quantity: 1,
    };

    if (typeof onAddToCart === 'function') {
      try {
        if (onAddToCart.length >= 2) {
          (onAddToCart as (ev: MouseEvent<HTMLButtonElement>, item: Book & CartItem) => void)(e, itemToAdd);
        } else {
          (onAddToCart as (item: Book & CartItem) => void)(itemToAdd);
        }
      } catch (err) {
        console.warn('onAddToCart handler error, falling back to direct addToCart:', err);
        addToCart(itemToAdd);
      }
    } else {
      addToCart(itemToAdd);
    }

    setAdded(true);
    success('Added to cart', {
      label: 'View cart',
      onClick: () => navigate('/cart'),
    });
    setTimeout(() => setAdded(false), 1800);
  };

  const inWishlist = isInWishlist(book.id);

  return (
    <Link
      to={getBookPath(book)}
      onClick={() => {
        if (book.id) recordBookClick(book.id);
      }}
      className="group flex flex-col bg-white border border-[#e2e8f0] hover:border-[#1E90FF]/50 rounded-2xl overflow-hidden h-full relative select-none transition-all duration-200 hover:shadow-[0_4px_14px_rgba(60,64,67,0.12)] hover:-translate-y-0.5"
    >
      {/* Google Play Books Cover Frame */}
      <div className="relative bg-[#f8f9fa] flex items-center justify-center overflow-hidden aspect-[3/4]">
        <img
          src={resolveCoverUrl(book.coverImage)}
          alt={`${book.title} by ${book.author} eBook cover`}
          width={240}
          height={320}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          loading="lazy"
          decoding="async"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = DEFAULT_BOOK_COVER;
          }}
        />

        {/* Wishlist Icon Button (Material 3 circular) */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const wasInWishlist = isInWishlist(book.id);
            toggleWishlist(book);
            if (wasInWishlist) {
              info('Removed from wishlist');
            } else {
              success('Saved to wishlist');
            }
          }}
          aria-label={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
          className={`absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer z-10 shadow-xs ${
            inWishlist
              ? 'bg-white text-[#dc2626]'
              : 'bg-black/40 text-white hover:bg-white hover:text-[#dc2626]'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${inWishlist ? 'fill-[#dc2626]' : ''}`} />
        </button>

        {/* Clean Material 3 Status Pill Badges */}
        <div className="absolute top-2 left-2 flex flex-col gap-1 z-10">
          {isFlash && flashPricing ? (
            <span className="bg-[#dc2626] text-white text-[10px] font-semibold px-2 py-0.5 rounded-full shadow-xs flex items-center gap-0.5">
              <Flame className="w-2.5 h-2.5 fill-white" />
              -{flashPricing.discountPercent}%
            </span>
          ) : (
            <>
              {book.bestseller && (
                <span className="bg-[#1E90FF] text-white text-[10px] font-semibold px-2.5 py-0.5 rounded-full shadow-xs">
                  Top seller
                </span>
              )}
              {book.featured && !book.bestseller && (
                <span className="bg-[#16a34a] text-white text-[10px] font-semibold px-2.5 py-0.5 rounded-full shadow-xs">
                  Featured
                </span>
              )}
              {Number(book.discountPercent) > 0 && !book.bestseller && !book.featured && (
                <span className="bg-[#dc2626] text-white text-[10px] font-semibold px-2 py-0.5 rounded-full shadow-xs">
                  -{book.discountPercent}%
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Material 3 Metadata Body */}
      <div className="flex flex-col flex-1 p-3 gap-1">
        <h3 className="text-[13px] sm:text-sm font-semibold text-[#202124] line-clamp-2 leading-snug group-hover:text-[#1E90FF] transition-colors min-h-[2.3rem] font-display">
          {book.title}
        </h3>

        <p className="text-xs text-[#64748b] truncate">
          {book.author}
        </p>

        {/* Compact Google Play Rating Row */}
        {numericRating > 0 && (
          <div className="flex items-center gap-1 pt-0.5 text-[11px] text-[#64748b]">
            <span className="font-medium text-[#202124]">{numericRating.toFixed(1)}</span>
            <Star className="w-3 h-3 fill-[#fbbc04] text-[#fbbc04]" />
            {book.clicks ? <span className="text-[10px]">({book.clicks})</span> : null}
          </div>
        )}

        {/* Price Row */}
        <div className="mt-auto pt-2 flex items-baseline gap-1.5 flex-wrap">
          <span className="text-sm font-semibold text-[#202124]">
            {formatPrice(finalPrice)}
          </span>
          {hasDiscount && finalOriginalPrice > finalPrice && (
            <span className="text-[11px] text-[#64748b] line-through">
              {formatPrice(finalOriginalPrice)}
            </span>
          )}
        </div>

        {/* Material 3 Pill Action Button (DodgerBlue primary, Green on Added) */}
        <button
          type="button"
          onClick={handleAdd}
          className={`mt-2 w-full py-2 px-3 rounded-full text-xs font-medium transition-all duration-150 cursor-pointer flex items-center justify-center gap-1.5 active:scale-[0.98] ${
            added
              ? 'bg-[#16a34a] text-white'
              : 'bg-[#E8F3FF] hover:bg-[#1E90FF] text-[#1063B0] hover:text-white'
          }`}
        >
          {added ? (
            <>
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Added</span>
            </>
          ) : (
            <>
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Add to cart</span>
            </>
          )}
        </button>
      </div>
    </Link>
  );
}
