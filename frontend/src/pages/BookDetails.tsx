import { useState, useEffect } from 'react';
import { useParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { 
  FiStar, 
  FiShoppingCart, 
  FiHeart, 
  FiArrowLeft, 
  FiShare2, 
  FiCheck, 
  FiShield, 
  FiUser, 
  FiList, 
  FiMessageSquare,
  FiBookOpen,
  FiSend,
  FiTrash2
} from 'react-icons/fi';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Breadcrumb from '../components/common/Breadcrumb';
import { getBookById, getSsrBookData, getBooks, getAuthorByName, recordBookClick, getBookReviews, createReview, deleteReview } from '../services/api';
import { useCurrency } from '../context/CurrencyContext';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../utils/imageUrl';
import { buildBookSeo, getCategoryPath, humanizeSlug } from '../utils/seo';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useFlashSale } from '../context/FlashSaleContext';
import { Flame } from 'lucide-react';
import BookCard from '../components/books/BookCard';
import SEO from '../components/seo/SEO';

export default function BookDetails() {
  const { slug, id } = useParams();
  const bookIdentifier = slug || id;
  const location = useLocation();
  const navigate = useNavigate();
  const initialSsrBook = getSsrBookData(bookIdentifier);
  const [book, setBook] = useState(initialSsrBook);
  const [relatedBooks, setRelatedBooks] = useState([]);
  const [authorBooks, setAuthorBooks] = useState([]);
  const [reviewsList, setReviewsList] = useState(Array.isArray(initialSsrBook?.reviews) ? initialSsrBook.reviews : []);
  const [isLoading, setIsLoading] = useState(!initialSsrBook);
  const [loadError, setLoadError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [isAdded, setIsAdded] = useState(false);

  // Review form state
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewName, setReviewName] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewFormError, setReviewFormError] = useState('');
  const [reviewFormSuccess, setReviewFormSuccess] = useState('');
  const [shareFeedback, setShareFeedback] = useState(false);

  const { user, isAuthenticated, openAuthModal } = useAuth();
  const { cart, addToCart } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const { isBookInFlashSale, getDiscountedPrice, countdown: flashCountdown } = useFlashSale();
  const { formatPrice } = useCurrency();

  const isFavorite = book ? isInWishlist(book.id) : false;
  const flashPricing = book ? getDiscountedPrice(book) : null;
  const effectivePrice = flashPricing ? flashPricing.salePrice : (book?.price || 0);

  useEffect(() => {
    let isMounted = true;

    async function load() {
      const ssrBook = getSsrBookData(bookIdentifier);
      if (ssrBook) {
        setBook(ssrBook);
        setLoadError(false);
        setIsLoading(false);
      } else {
        setIsLoading(true);
        setLoadError(false);
      }

      try {
        const item = ssrBook || (await getBookById(bookIdentifier));
        if (!isMounted) return;
        setBook(item || null);
        setLoadError(false);

        if (item) {
          // Redirect legacy /book/:id or UUID URLs to the canonical SEO /books/:slug URL
          if (item.slug && (location.pathname.startsWith('/book/') || (bookIdentifier && bookIdentifier !== item.slug))) {
            navigate(`/books/${item.slug}`, { replace: true });
          }

          // Record book click/view
          recordBookClick(item.id);

          // Set reviews
          if (Array.isArray(item.reviews) && item.reviews.length > 0) {
            setReviewsList(item.reviews);
          } else {
            getBookReviews(item.id).then((r) => {
              if (isMounted && r && r.success && Array.isArray(r.reviews)) {
                setReviewsList(r.reviews);
              }
            }).catch(() => {});
          }

          // Fetch related books in same category & other books by this author
          const promises = [];
          if (item.category) {
            promises.push(getBooks({ category: item.category }));
          } else {
            promises.push(Promise.resolve({ books: [] }));
          }

          if (item.author) {
            promises.push(getAuthorByName(item.author).catch(() => null));
          } else {
            promises.push(Promise.resolve(null));
          }

          const [catRes, authorRes] = await Promise.all(promises);
          if (!isMounted) return;

          const catList = Array.isArray(catRes?.books) ? catRes.books : [];
          setRelatedBooks(catList.filter(b => String(b.id) !== String(item.id)).slice(0, 4));

          const authList = Array.isArray(authorRes?.author?.books) ? authorRes.author.books : [];
          setAuthorBooks(authList.filter(b => String(b.id) !== String(item.id)));
        }
      } catch (err) {
        console.error('Error loading book details:', err);
        if (isMounted) {
          setLoadError(true);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    load();

    return () => {
      isMounted = false;
    };
  }, [bookIdentifier, location.pathname, navigate, retryToken]);

  useEffect(() => {
    if (user && !reviewName) {
      const defaultName = user.fullname || user.name || (user.email ? user.email.split('@')[0] : '');
      if (defaultName) setReviewName(defaultName);
    }
  }, [user, reviewName]);

  const fallbackBookTitle = humanizeSlug(bookIdentifier);

  if (isLoading && !book) {
    return (
      <div className="min-h-[70vh] bg-white flex flex-col items-center justify-center p-4">
        <SEO
          title={fallbackBookTitle ? `${fallbackBookTitle} | Buy Ebook Online - MidusaElibrary` : 'MidusaElibrary'}
          noindex={false}
        />
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs text-slate-400">Loading book details...</p>
      </div>
    );
  }

  if (loadError && !book) {
    return (
      <div className="min-h-[70vh] bg-white flex items-center justify-center p-4">
        <SEO
          title={fallbackBookTitle ? `${fallbackBookTitle} | Buy Ebook Online - MidusaElibrary` : 'MidusaElibrary'}
          noindex={false}
        />
        <Card hover={false} className="p-8 text-center max-w-sm w-full bg-white border border-slate-200 rounded-2xl">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#1E90FF] flex items-center justify-center mx-auto mb-3">
            <FiBookOpen className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900 mb-1">Unable to Load Book</h1>
          <p className="text-xs text-slate-500 mb-5">Our catalog is taking a moment to respond. Please try again.</p>
          <div className="flex flex-col gap-2">
            <Button size="sm" className="w-full" onClick={() => setRetryToken((t) => t + 1)}>
              Retry
            </Button>
            <Link to="/library">
              <Button variant="outline" size="sm" className="w-full">Browse Library</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (!book || book.isPublished === false) {
    return (
      <div className="min-h-[70vh] bg-white flex items-center justify-center p-4">
        <SEO title="Book Not Found | MidusaElibrary" noindex={true} />
        <Card hover={false} className="p-8 text-center max-w-sm w-full bg-white border border-slate-200 rounded-2xl">
          <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary flex items-center justify-center mx-auto mb-3">
            <FiBookOpen className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900 mb-1">Book Not Found</h1>
          <p className="text-xs text-slate-500 mb-5">The requested title could not be found or was removed.</p>
          <Link to="/library">
            <Button size="sm" className="w-full">Return to Library</Button>
          </Link>
        </Card>
      </div>
    );
  }


  const handleAddToCart = () => {
    // Always store the canonical DB price in cart.
    // Flash-sale discounts are computed at display/checkout time so they
    // always stay in sync with the backend.
    addToCart({
      ...book,
      price: book.price,          // real DB price — never the flash-sale price
      originalPrice: book.price,  // keep consistent
      discountPercent: 0,
      isFlashSale: false
    });
    setIsAdded(true);
    setTimeout(() => setIsAdded(false), 2000);
  };

  // 1-Tap Instant Buy: add book if not in cart and proceed to Checkout (requires sign-in for Library access)
  const handleBuyNow = () => {
    const alreadyInCart = Array.isArray(cart) && cart.some((item) => item.id === book.id);
    if (!alreadyInCart) {
      addToCart({
        ...book,
        price: book.price,
        originalPrice: book.price,
        discountPercent: 0,
        isFlashSale: false
      });
    }
    if (!isAuthenticated) {
      openAuthModal({ redirectPath: '/checkout', reason: 'checkout' });
      return;
    }
    navigate('/checkout');
  };

  const handleFavorite = () => {
    if (book) {
      toggleWishlist(book);
    }
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: book.title,
        text: book.description,
        url: window.location.href
      }).catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
      setShareFeedback(true);
      setTimeout(() => setShareFeedback(false), 2500);
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    setReviewFormError('');
    setReviewFormSuccess('');

    if (!reviewName.trim() || !reviewComment.trim()) {
      setReviewFormError('Please provide your name and review comment.');
      return;
    }
    if (!book || !book.id) return;

    setIsSubmittingReview(true);
    try {
      const res = await createReview(
        {
          bookId: book.id,
          reviewerName: reviewName.trim(),
          rating: Number(reviewRating),
          comment: reviewComment.trim(),
        },
        user?.token
      );

      if (res.review) {
        setReviewsList((prev) => [res.review, ...prev.filter((r) => r.id !== res.review.id)]);
      }
      if (res.bookRating !== undefined) {
        setBook((prev) => (prev ? { ...prev, rating: res.bookRating } : prev));
      }
      setReviewComment('');
      setReviewFormSuccess('Thank you! Your review has been published.');
      setTimeout(() => {
        setShowReviewForm(false);
        setReviewFormSuccess('');
      }, 2000);
    } catch (err) {
      setReviewFormError(err.message || 'Failed to submit review. Please try again.');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId) => {
    if (!window.confirm('Are you sure you want to delete this review?')) return;
    try {
      const res = await deleteReview(reviewId, user?.token);
      setReviewsList((prev) => prev.filter((r) => r.id !== reviewId));
      if (res.bookRating !== undefined) {
        setBook((prev) => (prev ? { ...prev, rating: res.bookRating } : prev));
      }
    } catch (err) {
      alert(err.message || 'Failed to delete review');
    }
  };

  // Safe table of contents from real data
  const tableOfContents = Array.isArray(book.tableOfContents) ? book.tableOfContents : [];

  const authorBio = book.authorBio || book.authorInfo || (book.author ? `${book.author} is an accomplished specialist and writer known for delivering research-driven insights and timeless guidance in the field of ${book.category || 'literature'}.` : '');

  const bookSeo = buildBookSeo(book, effectivePrice, reviewsList);

  return (
    <div className="min-h-screen py-6 pb-24 sm:py-10">
      <SEO {...bookSeo} />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Navigation Breadcrumb */}
        <div className="mb-6 flex items-center justify-between flex-wrap gap-2">
          <Breadcrumb
            items={
              book?.category
                ? [
                    { label: 'Categories', to: '/categories' },
                    { label: book.category, to: getCategoryPath(book.category, book.categorySlug) },
                    { label: book?.title || 'Book Details' }
                  ]
                : [
                    { label: 'Library', to: '/library' },
                    { label: book?.title || 'Book Details' }
                  ]
            }
          />
          <Link
            to="/library"
            className="inline-flex items-center text-xs font-semibold text-slate-400 hover:text-[#1E90FF] transition-colors group"
          >
            <FiArrowLeft className="mr-1 h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
            <span>All Books</span>
          </Link>
        </div>

        {/* ======================================================== */}
        {/* ABOVE THE FOLD SECTION                                   */}
        {/* Large Cover Image | Title | Author | Price | Rating | Purchase Button */}
        {/* ======================================================== */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 pb-12 border-b border-slate-100/80">
          
          {/* Large Cover Image */}
          <div className="md:col-span-5 lg:col-span-5">
            <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#f8f9fa] border border-[#dadce0] shadow-[0_8px_24px_rgba(32,33,36,0.12)]">
              <img
                src={resolveCoverUrl(book.coverImage)}
                alt={`${book.title} by ${book.author} eBook cover`}
                width="400"
                height="533"
                className="w-full h-full object-cover"
                loading="eager"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = DEFAULT_BOOK_COVER;
                }}
              />
              {book.bestseller && (
                <span className="absolute top-3.5 right-3.5 bg-white/95 border border-[#dadce0] text-[#202124] text-xs font-semibold px-3 py-1 rounded-full">
                  Top seller
                </span>
              )}
            </div>

            {/* Sub-actions below cover */}
            <div className="mt-3.5 flex gap-2.5">
              <Button
                variant="outline"
                size="sm"
                className="flex-1 text-xs"
                onClick={handleFavorite}
              >
                <FiHeart className={`mr-1.5 ${isFavorite ? 'fill-[#dc2626] text-[#dc2626]' : ''}`} />
                {isFavorite ? 'Saved' : 'Add to wishlist'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex-1 text-xs"
                onClick={handleShare}
              >
                <FiShare2 className="mr-1.5" />
                {shareFeedback ? 'Link copied' : 'Share'}
              </Button>
            </div>
          </div>

          {/* Core Info Above Fold */}
          <div className="md:col-span-7 lg:col-span-7 flex flex-col justify-between">
            <div>
              {/* Category Chip */}
              <Link
                to={getCategoryPath(book.category, book.categorySlug)}
                className="inline-block text-xs font-medium text-[#1063B0] bg-[#E8F3FF] hover:bg-[#D5E9FF] px-3 py-1 rounded-full mb-3 transition-colors"
              >
                {book.category}
              </Link>

              {/* Title */}
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-[#202124] tracking-tight leading-tight mb-2 font-display">
                {book.title}
              </h1>

              {/* Author */}
              <div className="flex items-center gap-1.5 mb-4">
                <span className="text-sm text-[#64748b]">By</span>
                <Link
                  to={`/author/${encodeURIComponent(book.author)}`}
                  className="text-sm font-medium text-[#1E90FF] hover:underline transition-colors"
                >
                  {book.author}
                </Link>
              </div>

              {/* Rating & Delivery Bar */}
              <div className="flex items-center gap-3 py-3 border-y border-[#e8eaed] mb-6">
                {Number(book.rating) > 0 || reviewsList.length > 0 ? (
                  <>
                    <div className="flex items-center text-[#202124] font-semibold text-sm">
                      <FiStar className="fill-[#fbbc04] text-[#fbbc04] w-4 h-4 mr-1" />
                      <span>
                        {Number(book.rating) > 0
                          ? Number(book.rating).toFixed(1)
                          : (reviewsList.reduce((s, r) => s + (Number(r.rating) || 0), 0) / reviewsList.length).toFixed(1)}
                      </span>
                    </div>
                    <span className="text-[#dadce0]">|</span>
                    <span className="text-xs text-[#64748b]">
                      {reviewsList.length} {reviewsList.length === 1 ? 'review' : 'reviews'}
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-[#64748b]">No reviews yet</span>
                )}
                <span className="text-[#dadce0]">|</span>
                <span className="text-xs text-[#16a34a] font-medium flex items-center">
                  <FiCheck className="mr-1" /> Instant PDF download
                </span>
              </div>

              {/* Clean Material 3 Price & Buy Card */}
              <div className="p-6 rounded-2xl bg-white border border-[#dadce0] mb-6">
                <div className="flex items-baseline justify-between mb-4">
                  <div>
                    {flashPricing && (
                      <div className="mb-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#dc2626]/10 text-[#dc2626] text-xs font-semibold">
                        <Flame className="w-3.5 h-3.5 fill-[#dc2626]" />
                        <span>Flash sale: -{flashPricing.discountPercent}% · Ends in {flashCountdown.hours}h {flashCountdown.minutes}m</span>
                      </div>
                    )}
                    <span className="text-xs font-medium text-[#64748b] block mb-1">
                      eBook price
                    </span>
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className="text-3xl font-bold tracking-tight text-[#202124] font-display">
                        {formatPrice(effectivePrice)}
                      </span>
                      {flashPricing ? (
                        <>
                          <span className="text-base font-medium text-[#F40009] line-through">
                            {formatPrice(flashPricing.originalPrice)}
                          </span>
                          <span className="text-xs font-semibold text-[#16a34a] bg-[#16a34a]/10 px-2.5 py-0.5 rounded-full">
                            Save {formatPrice(flashPricing.savings)}
                          </span>
                        </>
                      ) : (
                        book.discountPercent > 0 && book.originalPrice > book.price && (
                          <>
                            <span className="text-base font-medium text-[#F40009] line-through">
                              {formatPrice(book.originalPrice)}
                            </span>
                            <span className="text-xs font-semibold text-[#16a34a] bg-[#16a34a]/10 px-2.5 py-0.5 rounded-full">
                              {book.discountPercent}% off
                            </span>
                          </>
                        )
                      )}
                    </div>
                  </div>
                </div>

                {/* 1-Tap Instant Buy + Add to Cart Pill Buttons */}
                <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={handleBuyNow}
                    className="flex-1 py-3.5 px-6 rounded-full text-sm font-bold cursor-pointer transition-all flex items-center justify-center gap-2 bg-[#1E90FF] hover:bg-[#167CD9] text-white shadow-[0_6px_18px_rgba(30,144,255,0.3)] active:scale-[0.98]"
                  >
                    <FiShoppingCart className="w-4 h-4" />
                    <span>Buy Now · {formatPrice(effectivePrice)}</span>
                  </button>

                  <button
                    type="button"
                    className={`py-3.5 px-5 rounded-full text-sm font-semibold cursor-pointer transition-all flex items-center justify-center flex-shrink-0 active:scale-[0.98] ${
                      isAdded
                        ? 'bg-[#16a34a] text-white'
                        : 'bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#202124]'
                    }`}
                    onClick={handleAddToCart}
                  >
                    {isAdded ? (
                      <>
                        <FiCheck className="mr-1.5 w-4 h-4" />
                        <span>Added</span>
                      </>
                    ) : (
                      <>
                        <FiShoppingCart className="mr-1.5 w-4 h-4 text-[#1E90FF]" />
                        <span>Add to cart</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="mt-4 pt-4 border-t border-[#e8eaed] flex items-center justify-between flex-wrap gap-2 text-xs text-[#64748b]">
                  <div className="flex items-center gap-1.5">
                    <FiShield className="text-[#16a34a] w-4 h-4 flex-shrink-0" />
                    <span>M-PESA instant PDF · Saved forever in My Library</span>
                  </div>
                  <span className="font-medium text-[#202124]">Lifetime access</span>
                </div>
              </div>

              {/* Brief Excerpt */}
              <p className="text-xs sm:text-sm text-slate-600 line-clamp-3 leading-relaxed">
                {book.description}
              </p>
            </div>
          </div>
        </div>


        {/* ======================================================== */}
        {/* BELOW THE FOLD SECTION                                   */}
        {/* 1. Description                                           */}
        {/* 2. Table of contents                                     */}
        {/* 3. Author information                                    */}
        {/* 4. Related books                                         */}
        {/* 5. Reviews                                               */}
        {/* ======================================================== */}
        <div className="pt-12 space-y-14">

          {/* 1. Description Section */}
          <section>
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1E90FF] flex items-center justify-center">
                <FiBookOpen className="w-4 h-4" />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-black tracking-tight">
                Description &amp; Synopsis
              </h2>
            </div>
            <Card hover={false} className="p-6 sm:p-8 bg-white border border-slate-200/80 rounded-xl">
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                {book.description}
              </p>
            </Card>
          </section>

          {/* 2. Table of Contents Section (renders only if data exists) */}
          {tableOfContents.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1E90FF] flex items-center justify-center">
                  <FiList className="w-4 h-4" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-black tracking-tight">
                  Table of Contents
                </h2>
              </div>
              <Card hover={false} className="p-6 sm:p-8 bg-white border border-slate-200/80 rounded-xl">
                <div className="divide-y divide-slate-100">
                  {tableOfContents.map((chapter, index) => (
                    <div key={index} className="py-3 flex items-start gap-3">
                      <span className="w-6 h-6 rounded-xl bg-slate-100 text-slate-600 font-semibold text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                        {index + 1}
                      </span>
                      <span className="text-xs sm:text-sm font-medium text-slate-800">
                        {chapter}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            </section>
          )}

          {/* 3. Author Information Section */}
          <section>
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1E90FF] flex items-center justify-center">
                <FiUser className="w-4 h-4" />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-black tracking-tight">
                About the Author
              </h2>
            </div>
            <Card hover={false} className="p-6 sm:p-8 bg-white border border-slate-200/80 rounded-xl">
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Link
                      to={`/author/${encodeURIComponent(book.author)}`}
                      className="text-base sm:text-lg font-bold text-black hover:text-[#1E90FF] transition-colors"
                    >
                      {book.author}
                    </Link>
                    <p className="text-xs font-semibold text-[#1E90FF] mt-0.5">
                      Author • {book.category} Specialist
                    </p>
                  </div>

                  <Link
                    to={`/author/${encodeURIComponent(book.author)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors shadow-xs"
                  >
                    <span>View Author Profile &rarr;</span>
                  </Link>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mt-1">
                  {authorBio}
                </p>

                <Link
                  to={`/author/${encodeURIComponent(book.author)}`}
                  className="inline-flex items-center gap-1 mt-2 text-xs font-semibold text-[#1E90FF] hover:underline"
                >
                  View all books by {book.author} &rarr;
                </Link>
              </div>
            </Card>
          </section>

          {/* 4. Related Books Section */}
          {relatedBooks.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-black tracking-tight">
                    Related Books
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    More titles in {book.category}
                  </p>
                </div>
                <Link
                  to={`/library?category=${encodeURIComponent(book.category)}`}
                  className="text-xs font-semibold text-[#1E90FF] hover:underline"
                >
                  View Category &rarr;
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                {relatedBooks.map((item) => (
                  <div key={item.id} className="h-full">
                    <BookCard book={item} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 5. Reviews Section */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1E90FF] flex items-center justify-center">
                  <FiMessageSquare className="w-4 h-4" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-black tracking-tight">
                  Reader Reviews ({reviewsList.length})
                </h2>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="text-xs rounded-xl"
                onClick={() => setShowReviewForm(!showReviewForm)}
              >
                {showReviewForm ? 'Cancel' : 'Write a Review'}
              </Button>
            </div>

            {/* Interactive Write Review Form */}
            {showReviewForm && (
              <Card hover={false} className="p-6 bg-white border border-slate-200/80 rounded-xl mb-6 animate-fadeIn">
                <h3 className="text-sm font-bold text-black mb-4">Write Your Review</h3>
                {reviewFormError && (
                  <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-[#F40009] text-xs font-semibold">
                    {reviewFormError}
                  </div>
                )}
                {reviewFormSuccess && (
                  <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#00A651] text-xs font-semibold">
                    {reviewFormSuccess}
                  </div>
                )}
                <form onSubmit={handleSubmitReview} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Your Name *</label>
                      <input
                        type="text"
                        placeholder="e.g. John Doe"
                        value={reviewName}
                        onChange={(e) => setReviewName(e.target.value)}
                        required
                        className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20 focus:border-[#1E90FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Rating</label>
                      <select
                        value={reviewRating}
                        onChange={(e) => setReviewRating(Number(e.target.value))}
                        className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20 focus:border-[#1E90FF]"
                      >
                        <option value={5}>5 Stars - Outstanding</option>
                        <option value={4}>4 Stars - Great</option>
                        <option value={3}>3 Stars - Average</option>
                        <option value={2}>2 Stars - Below Expectations</option>
                        <option value={1}>1 Star - Poor</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Your Feedback *</label>
                    <textarea
                      rows={3}
                      placeholder="Share your thoughts on the content and quality..."
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      required
                      className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20 focus:border-[#1E90FF] resize-none"
                    />
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSubmittingReview}
                    className="text-xs rounded-xl bg-[#1E90FF] hover:bg-blue-600 text-white disabled:opacity-50"
                  >
                    <FiSend className="mr-1.5" />
                    {isSubmittingReview ? 'Submitting...' : 'Submit Review'}
                  </Button>
                </form>
              </Card>
            )}

            {/* Reviews List */}
            {reviewsList.length === 0 ? (
              <Card hover={false} className="p-6 text-center bg-white border border-dashed border-slate-200 rounded-xl">
                <p className="text-xs text-slate-500">No reviews yet for this title. Be the first to share your thoughts!</p>
              </Card>
            ) : (
              <div className="space-y-3">
              {reviewsList.map((rev) => {
                const canDelete = Boolean(
                  user && (
                    (rev.userId && String(rev.userId) === String(user.id)) ||
                    user.role === 'admin'
                  )
                );

                return (
                  <Card hover={false} key={rev.id} className="p-5 bg-white border border-slate-200/80 rounded-xl">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center">
                          {(rev.user || rev.reviewerName)?.[0] || 'U'}
                        </div>
                        <div>
                          <p className="font-bold text-xs sm:text-sm text-black">
                            {rev.user || rev.reviewerName}
                          </p>
                          {rev.verifiedPurchase ? (
                            <span className="text-[10px] text-[#00A651] font-semibold flex items-center">
                              <FiCheck className="mr-0.5" /> Verified Purchase
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400 font-medium">
                              Reader
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center text-amber-500 text-xs font-bold">
                          <FiStar className="fill-amber-400 text-amber-400 w-3.5 h-3.5 mr-1" />
                          <span>{rev.rating}.0</span>
                        </div>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteReview(rev.id)}
                            className="p-1 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors"
                            title="Delete review"
                          >
                            <FiTrash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mt-2">
                      &ldquo;{rev.comment}&rdquo;
                    </p>
                    <p className="text-[10px] text-slate-400 mt-2">{rev.date}</p>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        </div>
      </div>

      {/* ── Sticky Mobile Thumb-Zone 1-Tap Buy Now Bar ── */}
      <div
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#e2e8f0] px-4 py-3 shadow-[0_-6px_24px_rgba(15,23,42,0.08)]"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-[#64748b] truncate leading-tight">{book.title}</p>
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-extrabold text-[#202124] font-display">
                {formatPrice(effectivePrice)}
              </span>
              {flashPricing ? (
                <span className="text-xs font-medium text-[#F40009] line-through">
                  {formatPrice(flashPricing.originalPrice)}
                </span>
              ) : (
                book.discountPercent > 0 &&
                book.originalPrice > book.price && (
                  <span className="text-xs font-medium text-[#F40009] line-through">
                    {formatPrice(book.originalPrice)}
                  </span>
                )
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleBuyNow}
            className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[44px] rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-sm font-bold shadow-sm active:scale-[0.98] flex-shrink-0 cursor-pointer"
          >
            <FiShoppingCart className="w-4 h-4" />
            <span>Buy Now</span>
          </button>
        </div>
      </div>
    </div>
  );
}
