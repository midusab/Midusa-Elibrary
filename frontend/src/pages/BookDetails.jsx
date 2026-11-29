import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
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
import { getBookById, getBooks, getAuthorByName, recordBookClick, getBookReviews, createReview, deleteReview } from '../services/api';
import { formatPrice } from '../utils/currency';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../utils/imageUrl';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useFlashSale } from '../context/FlashSaleContext';
import { Flame, Clock } from 'lucide-react';
import BookCard from '../components/books/BookCard';
import SEO from '../components/seo/SEO';

export default function BookDetails() {
  const { id } = useParams();
  const [book, setBook] = useState(null);
  const [relatedBooks, setRelatedBooks] = useState([]);
  const [authorBooks, setAuthorBooks] = useState([]);
  const [reviewsList, setReviewsList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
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

  const { user } = useAuth();
  const { cart, addToCart } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const { isBookInFlashSale, getDiscountedPrice, countdown: flashCountdown } = useFlashSale();

  const isFavorite = book ? isInWishlist(book.id) : false;
  const flashPricing = book ? getDiscountedPrice(book) : null;
  const effectivePrice = flashPricing ? flashPricing.salePrice : (book?.price || 0);

  useEffect(() => {
    let isMounted = true;

    async function load() {
      setIsLoading(true);
      try {
        const item = await getBookById(id);
        if (!isMounted) return;
        setBook(item || null);

        if (item) {
          // Record book click/view
          recordBookClick(item.id);

          // Set reviews
          if (Array.isArray(item.reviews) && item.reviews.length > 0) {
            setReviewsList(item.reviews);
          } else {
            getBookReviews(item.id).then((r) => {
              if (r && r.success && Array.isArray(r.reviews)) {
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
        if (isMounted) setBook(null);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    load();

    return () => {
      isMounted = false;
    };
  }, [id]);

  useEffect(() => {
    if (user && !reviewName) {
      const defaultName = user.fullname || user.name || (user.email ? user.email.split('@')[0] : '');
      if (defaultName) setReviewName(defaultName);
    }
  }, [user]);

  // Dynamic SEO & Schema.org Structured Data for Google/Bing Indexing
  useEffect(() => {
    if (!book) return;

    const previousTitle = document.title;
    const pageTitle = `${book.title} by ${book.author} | MidusaElibrary`;
    document.title = pageTitle;

    const metaDescriptionText = `Buy "${book.title}" by ${book.author} online in Kenya at MidusaElibrary. Instant digital delivery with M-Pesa. ${book.description ? book.description.substring(0, 140).replace(/"/g, "'") : ''}...`;

    // Helper to safely set or create meta tags
    const setMetaTag = (attribute, attrValue, content) => {
      let element = document.querySelector(`meta[${attribute}="${attrValue}"]`);
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute(attribute, attrValue);
        document.head.appendChild(element);
      }
      element.setAttribute('content', content);
    };

    const canonicalBookUrl = `https://midusaelibrary.co.ke/book/${book.id}`;
    let canonicalLink = document.querySelector('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalBookUrl);

    setMetaTag('name', 'description', metaDescriptionText);
    setMetaTag('property', 'og:title', pageTitle);
    setMetaTag('property', 'og:description', metaDescriptionText);
    setMetaTag('property', 'og:type', 'book');
    setMetaTag('property', 'og:url', canonicalBookUrl);
    if (book.coverImage) {
      setMetaTag('property', 'og:image', book.coverImage);
      setMetaTag('name', 'twitter:image', book.coverImage);
    }
    setMetaTag('property', 'product:price:amount', String(book.price || 0));
    setMetaTag('property', 'product:price:currency', 'KES');
    setMetaTag('name', 'twitter:title', pageTitle);
    setMetaTag('name', 'twitter:description', metaDescriptionText);

    // Schema.org JSON-LD structured data for Google Search rich snippets
    const structuredData = {
      '@context': 'https://schema.org',
      '@type': 'Book',
      name: book.title,
      author: {
        '@type': 'Person',
        name: book.author || 'Author'
      },
      description: book.description || '',
      image: book.coverImage || undefined,
      genre: book.category || 'General',
      offers: {
        '@type': 'Offer',
        price: book.price || 0,
        priceCurrency: 'KES',
        availability: 'https://schema.org/InStock',
        url: window.location.href,
        seller: {
          '@type': 'Organization',
          name: 'MidusaElibrary'
        }
      }
    };

    if (book.rating && Number(book.rating) > 0) {
      structuredData.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Number(book.rating),
        reviewCount: Math.max(1, reviewsList?.length || 1)
      };
    }

    let scriptTag = document.getElementById('book-schema-ldjson');
    if (!scriptTag) {
      scriptTag = document.createElement('script');
      scriptTag.id = 'book-schema-ldjson';
      scriptTag.type = 'application/ld+json';
      document.head.appendChild(scriptTag);
    }
    scriptTag.textContent = JSON.stringify(structuredData);

    return () => {
      document.title = previousTitle;
      const tag = document.getElementById('book-schema-ldjson');
      if (tag) tag.remove();
    };
  }, [book, reviewsList]);

  if (isLoading) {
    return (
      <div className="min-h-[70vh] bg-white flex flex-col items-center justify-center p-4">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs text-slate-400">Loading book details...</p>
      </div>
    );
  }

  if (!book) {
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

  return (
    <div className="min-h-screen py-6 sm:py-10">
      <SEO
        title={`${book.title} by ${book.author} — eBook | MidusaElibrary`}
        description={book.description?.slice(0, 155) || `Buy ${book.title} by ${book.author} on MidusaElibrary. Instant download with M-PESA checkout.`}
        canonical={`https://midusaelibrary.co.ke/book/${book.id}`}
        ogImage={resolveCoverUrl(book.coverImage)}
        ogType="book"
        schema={{
          "@context": "https://schema.org",
          "@type": "Book",
          "name": book.title,
          "author": {
            "@type": "Person",
            "name": book.author
          },
          "bookFormat": "https://schema.org/EBook",
          "inLanguage": "en",
          "description": book.description,
          "image": resolveCoverUrl(book.coverImage),
          "offers": {
            "@type": "Offer",
            "price": book.price,
            "priceCurrency": "KES",
            "availability": "https://schema.org/InStock",
            "url": `https://midusaelibrary.co.ke/book/${book.id}`,
            "seller": {
              "@type": "Organization",
              "name": "MidusaElibrary"
            }
          },
          ...(book.rating ? {
            "aggregateRating": {
              "@type": "AggregateRating",
              "ratingValue": book.rating,
              "reviewCount": Math.max(reviewsList.length, 1)
            }
          } : {})
        }}
      />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Navigation Breadcrumb */}
        <div className="mb-6 flex items-center justify-between flex-wrap gap-2">
          <Breadcrumb
            items={[
              { label: 'Library', to: '/library' },
              ...(book?.category ? [{ label: book.category, to: `/library?category=${encodeURIComponent(book.category)}` }] : []),
              { label: book?.title || 'Book Details' }
            ]}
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
            <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-slate-100/70 border border-white/80 shadow-md">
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
              <span className="absolute top-3.5 left-3.5 liquid-glass-pill text-black text-xs font-bold px-3 py-1 rounded-xl border border-white/80">
                {book.category}
              </span>
              {book.bestseller && (
                <span className="absolute top-3.5 right-3.5 bg-[#F40009] text-white text-xs font-bold px-3 py-1 rounded-xl shadow-xs">
                  Bestseller
                </span>
              )}
            </div>

            {/* Sub-actions below cover */}
            <div className="mt-3 flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="flex-1 text-xs rounded-xl"
                onClick={handleFavorite}
              >
                <FiHeart className={`mr-1.5 ${isFavorite ? 'fill-[#F40009] text-[#F40009]' : ''}`} />
                {isFavorite ? 'Saved to Wishlist' : 'Add to Wishlist'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex-1 text-xs rounded-xl"
                onClick={handleShare}
              >
                <FiShare2 className="mr-1.5" />
                {shareFeedback ? 'Copied Link!' : 'Share Title'}
              </Button>
            </div>
          </div>

          {/* Core Info Above Fold */}
          <div className="md:col-span-7 lg:col-span-7 flex flex-col justify-between">
            <div>
              {/* Category Pill */}
              <div className="inline-block text-xs font-bold text-[#1E90FF] uppercase tracking-wider liquid-glass-pill px-3 py-1 rounded-xl mb-3 border border-white/80">
                {book.category}
              </div>

              {/* Title */}
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-black tracking-tight leading-tight mb-2">
                {book.title}
              </h1>

              {/* Author */}
              <div className="flex items-center gap-2 mb-4">
                <span className="text-sm sm:text-base text-slate-600">By</span>
                <span className="text-sm sm:text-base font-bold text-black">{book.author}</span>
              </div>

              {/* Rating */}
              <div className="flex items-center gap-3 py-3 border-y border-slate-100/80 mb-6">
                <div className="flex items-center text-amber-500 font-bold text-sm">
                  <FiStar className="fill-amber-400 text-amber-400 w-4 h-4 mr-1.5" />
                  <span>{book.rating || 4.8}</span>
                </div>
                <span className="text-slate-300">|</span>
                <span className="text-xs text-slate-600 font-medium">
                  {reviewsList.length} verified reader {reviewsList.length === 1 ? 'review' : 'reviews'}
                </span>
                <span className="text-slate-300">|</span>
                <span className="text-xs text-[#00A651] font-semibold flex items-center">
                  <FiCheck className="mr-1" /> Instant Digital Delivery
                </span>
              </div>

              {/* Price Display in Kenyan Shillings — Liquid Glass */}
              <div className="p-6 rounded-2xl liquid-glass specular-sheen mb-6 border border-white/70 shadow-sm">
                <div className="flex items-baseline justify-between mb-4">
                  <div>
                    {flashPricing && (
                      <div className="mb-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-xs font-bold border border-red-200 animate-pulse">
                        <Flame className="w-3.5 h-3.5 fill-red-600 text-red-600" />
                        <span>FLASH SALE: -{flashPricing.discountPercent}% OFF • Ends in {flashCountdown.hours}h {flashCountdown.minutes}m {flashCountdown.seconds}s</span>
                      </div>
                    )}
                    <span className="text-xs font-semibold text-slate-500 block uppercase tracking-wider mb-1">
                      Price
                    </span>
                    <div className="flex flex-wrap items-baseline gap-3">
                      <span className={`text-3xl sm:text-4xl font-extrabold tracking-tight ${flashPricing ? 'text-red-600' : 'text-black'}`}>
                        {formatPrice(effectivePrice)}
                      </span>
                      {flashPricing ? (
                        <>
                          <span className="text-lg sm:text-xl text-slate-400 line-through">
                            {formatPrice(flashPricing.originalPrice)}
                          </span>
                          <span className="text-xs font-extrabold text-white bg-red-600 px-2 py-0.5 rounded-lg shadow-xs">
                            SAVE {formatPrice(flashPricing.savings)}
                          </span>
                        </>
                      ) : (
                        book.discountPercent > 0 && book.originalPrice > book.price && (
                          <>
                            <span className="text-lg sm:text-xl text-slate-400 line-through">
                              {formatPrice(book.originalPrice)}
                            </span>
                            <span className="text-xs font-extrabold text-[#F40009] bg-red-50 px-2 py-0.5 rounded-xl border border-red-200">
                              {book.discountPercent}% OFF
                            </span>
                          </>
                        )
                      )}
                    </div>
                  </div>
                </div>

                {/* Purchase Buttons - Add to Cart and View Cart */}
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    className={`flex-1 py-3.5 px-6 rounded-xl text-sm sm:text-base font-bold cursor-pointer transition-all flex items-center justify-center text-white ${
                      isAdded
                        ? 'bg-[#00A651] hover:bg-[#008f44]'
                        : 'bg-[#F40009] hover:bg-[#d00008]'
                    }`}
                    onClick={handleAddToCart}
                  >
                    {isAdded ? (
                      <>
                        <FiCheck className="mr-2 w-5 h-5" />
                        Added to Cart ({formatPrice(effectivePrice)})
                      </>
                    ) : (
                      <>
                        <FiShoppingCart className="mr-2 w-5 h-5" />
                        Add to Cart ({formatPrice(effectivePrice)})
                      </>
                    )}
                  </button>

                  {(isAdded || (cart && cart.some(item => item.id === book?.id))) && (
                    <Link
                      to="/cart"
                      className="py-3.5 px-6 rounded-xl text-sm sm:text-base font-bold transition-all flex items-center justify-center bg-slate-900 hover:bg-black text-white cursor-pointer shadow-md flex-shrink-0"
                    >
                      <FiShoppingCart className="mr-2 w-4 h-4 text-[#1E90FF]" />
                      <span>View Cart</span>
                    </Link>
                  )}
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <FiShield className="text-[#00A651] w-4 h-4" />
                    <span>Secure M-PESA Checkout · Instant Digital Delivery</span>
                  </div>
                  <span>Lifetime Access</span>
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
                        onChange={(e) => setReviewRating(e.target.value)}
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
    </div>
  );
}
