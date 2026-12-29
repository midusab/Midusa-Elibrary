import { useState, useEffect, useRef, useMemo, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Zap,
  BookOpen,
  TrendingUp,
  Award,
} from 'lucide-react';
import HeroCarousel from '../components/layout/HeroCarousel';
import FlashSaleBanner from '../components/layout/FlashSaleBanner';
import BundlePacksSection from '../components/bundles/BundlePacksSection';
import LoadingSkeleton from '../components/ui/LoadingSkeleton';
import BookCard from '../components/books/BookCard';
import SEO from '../components/seo/SEO';
import { getBooks, getCachedBooksSync } from '../services/api';
import { useCart } from '../context/CartContext';
import { getCategoryPath } from '../utils/seo';
import type { Book } from '../types';

interface BookShelfProps {
  title: string;
  subtitle?: string;
  icon?: ComponentType<{ className?: string; style?: React.CSSProperties }>;
  accentColor?: string;
  books: Book[];
  loading: boolean;
  viewAllLink?: string;
  onAddToCart: (book: Book) => void;
}

/* ─────────────────── Google Play Books Style Horizontal Shelf ─────────────────── */
function BookShelf({
  title,
  subtitle,
  icon: Icon,
  accentColor = '#1E90FF',
  books,
  loading,
  viewAllLink,
  onAddToCart,
}: BookShelfProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);

  const scroll = (dir: number) => {
    if (!rowRef.current) return;
    rowRef.current.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  return (
    <section className="py-2.5 sm:py-3 shelf-cv">
      <div className="max-w-[1440px] mx-auto">
        {/* Google Play Books Section Header */}
        <div className="flex items-center justify-between mb-3 sm:mb-4 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {Icon && (
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: `${accentColor}14` }}
              >
                <Icon className="w-4 h-4" style={{ color: accentColor }} />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-base sm:text-[21px] font-semibold text-[#202124] tracking-tight truncate font-display">
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-[#64748b] hidden sm:block">{subtitle}</p>
              )}
            </div>
          </div>

          {viewAllLink && (
            <Link
              to={viewAllLink}
              className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-full text-xs sm:text-sm text-[#1E90FF] hover:bg-[#E8F3FF] font-medium transition-colors flex-shrink-0"
            >
              <span>See all</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          )}
        </div>

        {/* Scrollable Row with Snap-Scroll on Mobile + Floating Arrows on Desktop */}
        <div className="relative group/shelf">
          <button
            type="button"
            onClick={() => scroll(-1)}
            aria-label="Scroll left"
            className="hidden sm:flex absolute left-0 top-1/2 -translate-y-1/2 -translate-x-3 z-20 w-10 h-10 bg-white hover:bg-[#f8f9fa] text-[#3c4043] rounded-full items-center justify-center opacity-0 group-hover/shelf:opacity-100 transition-all cursor-pointer border border-[#dadce0] shadow-[0_2px_8px_rgba(60,64,67,0.2)]"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div
            ref={rowRef}
            className="flex gap-3 sm:gap-4 overflow-x-auto pb-3 pt-1 -mx-3 px-3 sm:mx-0 sm:px-0 scroll-smooth snap-x snap-mandatory overscroll-x-contain"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {loading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="flex-shrink-0 w-[148px] sm:w-44 snap-start">
                    <LoadingSkeleton className="w-full aspect-[3/4] rounded-2xl mb-2" />
                    <LoadingSkeleton className="h-3.5 w-3/4 rounded-md mb-1.5" />
                    <LoadingSkeleton className="h-3 w-1/2 rounded-md mb-2" />
                    <LoadingSkeleton className="h-8 w-full rounded-full" />
                  </div>
                ))
              : books.map((book) => (
                  <div key={book.id} className="flex-shrink-0 w-[148px] sm:w-44 snap-start">
                    <BookCard book={book} onAddToCart={onAddToCart} />
                  </div>
                ))}
          </div>

          <button
            type="button"
            onClick={() => scroll(1)}
            aria-label="Scroll right"
            className="hidden sm:flex absolute right-0 top-1/2 -translate-y-1/2 translate-x-3 z-20 w-10 h-10 bg-white hover:bg-[#f8f9fa] text-[#3c4043] rounded-full items-center justify-center opacity-0 group-hover/shelf:opacity-100 transition-all cursor-pointer border border-[#dadce0] shadow-[0_2px_8px_rgba(60,64,67,0.2)]"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </section>
  );
}

/* ─────────────────── Main Hero Page ─────────────────── */
export default function Hero() {
  const { addToCart } = useCart();

  const [allBooks, setAllBooks] = useState<Book[]>(() => getCachedBooksSync({ limit: 500, compact: true }) || []);
  const [loading, setLoading] = useState<boolean>(() => {
    const cached = getCachedBooksSync({ limit: 500, compact: true });
    return !(cached && cached.length > 0);
  });

  // Single compact catalog request (Edge CDN cached + localStorage SWR)
  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const res = await getBooks({ limit: 500, compact: true });
        if (!mounted) return;
        if (Array.isArray(res?.books) && res.books.length > 0) {
          setAllBooks(res.books);
        }
      } catch {
        // silent
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, []);

  const { featuredBooks, bestsellers, recentBooks, categoryShelfEntries, categoryNames } = useMemo(() => {
    const recent = allBooks.slice(0, 12);
    const best = allBooks.filter((b) => Boolean(b.bestseller)).slice(0, 12);
    const feat = allBooks.filter((b) => Boolean(b.featured)).slice(0, 12);
    const catMap: Record<string, Book[]> = {};
    allBooks.forEach((b) => {
      const cat = b.category || 'General';
      if (!catMap[cat]) catMap[cat] = [];
      if (catMap[cat].length < 14) catMap[cat].push(b);
    });
    const entries = Object.entries(catMap).filter(([, list]) => list.length >= 2);
    return {
      featuredBooks: feat,
      bestsellers: best,
      recentBooks: recent,
      categoryShelfEntries: entries,
      categoryNames: entries.map(([name]) => name),
    };
  }, [allBooks]);

  return (
    <div className="min-h-screen bg-white text-[#202124] pb-16">
      <SEO
        title="M-PESA eBooks Kenya — Kenyan eBooks for Sale (KES 70–105) | MidusaElibrary"
        description="Buy Kenyan eBooks for sale from KES 70–105 — more affordable than any second hand book store. Instant PDF download via M-PESA: The Alchemist, Dopamine Discipline, The Let Them Theory & more."
        canonical="https://midusaelibrary.co.ke/"
        schema={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebSite',
              '@id': 'https://midusaelibrary.co.ke/#website',
              url: 'https://midusaelibrary.co.ke',
              name: 'MidusaElibrary',
              description: "Kenya's premier digital bookstore and eBook platform.",
              potentialAction: {
                '@type': 'SearchAction',
                target: 'https://midusaelibrary.co.ke/library?search={search_term_string}',
                'query-input': 'required name=search_term_string',
              },
            },
            {
              '@type': 'BookStore',
              '@id': 'https://midusaelibrary.co.ke/#bookstore',
              name: 'MidusaElibrary',
              url: 'https://midusaelibrary.co.ke',
              currenciesAccepted: 'KES',
              paymentAccepted: 'M-PESA',
              priceRange: 'KES 70 - KES 105',
              areaServed: { '@type': 'Country', name: 'Kenya' },
            },
          ],
        }}
      />

      <h1 className="sr-only">MidusaElibrary — Kenya&apos;s Premier Digital eBook Store &amp; Online Library</h1>

      {/* Featured Carousel (Preserved & Material 3 Framed) */}
      <HeroCarousel
        books={recentBooks}
        loading={loading}
        onAddToCart={addToCart}
      />

      {/* Google Play Books Category Quick-Filter Chips */}
      {categoryNames.length > 0 && (
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 pt-6">
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            <Link
              to="/library"
              className="px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium bg-[#E8F3FF] text-[#1063B0] border border-[#1E90FF]/25 hover:bg-[#D5E9FF] transition-colors whitespace-nowrap"
            >
              All eBooks
            </Link>
            {categoryNames.map((cat) => (
              <Link
                key={cat}
                to={getCategoryPath(cat)}
                className="px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium bg-white text-[#3c4043] border border-[#dadce0] hover:bg-[#f8f9fa] hover:border-[#1E90FF]/50 hover:text-[#1E90FF] transition-colors whitespace-nowrap"
              >
                {cat}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Main Content Shelves */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-6 space-y-6">
        <FlashSaleBanner books={allBooks} />

        <BundlePacksSection />

        {(loading || bestsellers.length > 0) && (
          <BookShelf
            title="Top selling"
            subtitle="Most popular eBooks on MidusaElibrary"
            icon={TrendingUp}
            accentColor="#1E90FF"
            books={bestsellers}
            loading={loading}
            viewAllLink="/library?bestseller=true"
            onAddToCart={addToCart}
          />
        )}

        {(loading || featuredBooks.length > 0) && (
          <BookShelf
            title="Editor's choice"
            subtitle="Hand-picked reads selected for you"
            icon={Award}
            accentColor="#16a34a"
            books={featuredBooks}
            loading={loading}
            viewAllLink="/library?sortBy=featured"
            onAddToCart={addToCart}
          />
        )}

        {(loading || recentBooks.length > 0) && (
          <BookShelf
            title="New releases"
            subtitle="Fresh additions available for instant M-PESA download"
            icon={Zap}
            accentColor="#1E90FF"
            books={recentBooks}
            loading={loading}
            viewAllLink="/library?sortBy=created_at"
            onAddToCart={addToCart}
          />
        )}

        {!loading &&
          categoryShelfEntries.map(([catName, catBooks]) => (
            <BookShelf
              key={catName}
              title={catName}
              icon={BookOpen}
              accentColor="#1E90FF"
              books={catBooks}
              loading={false}
              viewAllLink={getCategoryPath(catName)}
              onAddToCart={addToCart}
            />
          ))}
      </div>
    </div>
  );
}
