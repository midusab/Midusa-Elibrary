import { useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Star, Plus, Check, Flame } from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import { useFlashSale } from '../../context/FlashSaleContext';
import { useToast } from '../../context/ToastContext';
import { recordBookClick } from '../../services/api';
import { resolveCoverUrl, buildCoverSrcSet, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';
import { getBookPath } from '../../utils/seo';
import type { Book, CartItem, FlashPricing } from '../../types';

export interface BookCardProps {
  book?: Book | null;
  onAddToCart?:
    | ((item: Book & Partial<CartItem>) => void)
    | ((e: MouseEvent<HTMLButtonElement>, item: Book & Partial<CartItem>) => void);
}

export default function BookCard({ book, onAddToCart }: BookCardProps) {
  const [added, setAdded] = useState(false);
  const navigate = useNavigate();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const { addToCart } = useCart();
  const { isLive, isBookInFlashSale, getDiscountedPrice } = useFlashSale();
  const { success, info } = useToast();
  const { formatPrice } = useCurrency();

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
      className="group flex flex-col bg-white border border-[#e2e8f0] hover:border-[#dadce0] rounded-2xl overflow-hidden h-full relative select-none transition-all duration-200 hover:shadow-[0_4px_14px_rgba(60,64,67,0.12)] hover:-translate-y-0.5"
    >
      {/* Google Play Books Clean Cover Frame */}
      <div className="relative bg-[#f8f9fa] flex items-center justify-center overflow-hidden aspect-[3/4]">
        <img
          src={resolveCoverUrl(book.coverImage, 600)}
          srcSet={buildCoverSrcSet(book.coverImage, [360, 600, 800])}
          sizes="(max-width: 640px) 46vw, 220px"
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

        {/* Subtle Wishlist Button (visible on hover or when saved) */}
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
          className={`absolute top-2 right-2 w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all cursor-pointer z-10 ${
            inWishlist
              ? 'bg-white text-[#dc2626] shadow-xs opacity-100'
              : 'bg-black/45 text-white hover:bg-white hover:text-[#dc2626] opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${inWishlist ? 'fill-[#dc2626]' : ''}`} />
        </button>

        {/* Minimal Status Badge (only Flash Sale or Top seller) */}
        {isFlash && flashPricing ? (
          <span className="absolute top-2 left-2 bg-[#dc2626] text-white text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-0.5 z-10">
            <Flame className="w-2.5 h-2.5 fill-white" />
            -{flashPricing.discountPercent}%
          </span>
        ) : book.bestseller ? (
          <span className="absolute top-2 left-2 bg-white/95 text-[#202124] border border-[#dadce0] text-[10px] font-semibold px-2 py-0.5 rounded-full z-10">
            Top seller
          </span>
        ) : null}
      </div>

      {/* Minimal Google Play Books Metadata Footer */}
      <div className="flex flex-col flex-1 p-3 gap-0.5">
        <h3 className="text-[13px] sm:text-sm font-medium text-[#202124] line-clamp-2 leading-snug group-hover:text-[#1E90FF] transition-colors min-h-[2.25rem] font-display">
          {book.title}
        </h3>

        <p className="text-xs text-[#64748b] truncate">
          {book.author}
        </p>

        {numericRating > 0 && (
          <div className="flex items-center gap-1 pt-0.5 text-[11px] text-[#64748b]">
            <span className="font-medium text-[#202124]">{numericRating.toFixed(1)}</span>
            <Star className="w-3 h-3 fill-[#fbbc04] text-[#fbbc04]" />
          </div>
        )}

        {/* Calm Bottom Row: Price + Subtle Circular Quick-Add */}
        <div className="mt-auto pt-2.5 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
            <span className="text-[13px] sm:text-sm font-semibold text-[#202124]">
              {formatPrice(finalPrice)}
            </span>
            {hasDiscount && finalOriginalPrice > finalPrice && (
              <span className="text-[11px] font-medium text-[#F40009] line-through">
                {formatPrice(finalOriginalPrice)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleAdd}
            aria-label={added ? 'Added to cart' : 'Add to cart'}
            title={added ? 'Added to cart' : 'Add to cart'}
            className={`w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-all cursor-pointer active:scale-95 ${
              added
                ? 'bg-[#16a34a] text-white'
                : 'bg-[#f1f3f4] hover:bg-[#1E90FF] text-[#3c4043] hover:text-white'
            }`}
          >
            {added ? (
              <Check className="w-4 h-4 stroke-[2.5]" />
            ) : (
              <Plus className="w-4 h-4 stroke-[2.2]" />
            )}
          </button>
        </div>
      </div>
    </Link>
  );
}
