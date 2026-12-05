import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { FiArrowLeft, FiBookOpen } from 'react-icons/fi';
import Breadcrumb from '../components/common/Breadcrumb';
import BookCard from '../components/books/BookCard';
import { BookCardSkeleton } from '../components/ui/LoadingSkeleton';
import SEO from '../components/seo/SEO';
import { getCategoryBySlug, getCategories } from '../services/api';
import { useCart } from '../context/CartContext';
import { SITE_ORIGIN, getBookPath, getCategoryPath, slugify, buildSiteIdentityNodes } from '../utils/seo';

export default function CategoryLanding() {
  const { slug } = useParams();
  const { addToCart } = useCart();

  const [category, setCategory] = useState(null);
  const [books, setBooks] = useState([]);
  const [otherCategories, setOtherCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      setNotFound(false);
      setLoadError(false);
      try {
        const [catData, allCats] = await Promise.all([
          getCategoryBySlug(slug),
          getCategories().catch(() => [])
        ]);
        if (!mounted) return;

        if (!catData || !catData.category) {
          setNotFound(true);
          setCategory(null);
          setBooks([]);
        } else {
          setCategory(catData.category);
          setBooks(Array.isArray(catData.books) ? catData.books : []);
        }

        const cleanCats = Array.isArray(allCats) ? allCats : [];
        setOtherCategories(
          cleanCats.filter(
            (c) => (c.slug || slugify(c.name, 60)).toLowerCase() !== String(slug || '').toLowerCase()
          )
        );
      } catch {
        if (mounted) setLoadError(true);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return () => {
      mounted = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen py-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SEO title="Categories | MidusaElibrary" noindex={false} />
        <div className="h-8 w-56 bg-slate-200/70 rounded-lg animate-pulse mb-4" />
        <div className="h-4 w-96 max-w-full bg-slate-200/60 rounded-lg animate-pulse mb-8" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <BookCardSkeleton key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (loadError && !category) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4">
        <SEO title="eBook Categories | MidusaElibrary" noindex={false} />
        <div className="max-w-md w-full text-center bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#1E90FF] flex items-center justify-center mx-auto mb-3">
            <FiBookOpen className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">Unable to Load Category</h1>
          <p className="text-xs sm:text-sm text-slate-500 mb-5">
            Our catalog is taking a moment to respond. Please browse all categories or refresh.
          </p>
          <Link
            to="/categories"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#1E90FF] text-white text-xs sm:text-sm font-bold hover:bg-[#167CD9] transition-colors"
          >
            Browse All Categories
          </Link>
        </div>
      </div>
    );
  }

  if (notFound || !category) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4">
        <SEO title="Category Not Found | MidusaElibrary" noindex={true} />
        <div className="max-w-md w-full text-center bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#1E90FF] flex items-center justify-center mx-auto mb-3">
            <FiBookOpen className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">Category Not Found</h1>
          <p className="text-xs sm:text-sm text-slate-500 mb-5">
            The eBook category you are looking for does not exist or has no listings yet.
          </p>
          <Link
            to="/categories"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#1E90FF] text-white text-xs sm:text-sm font-bold hover:bg-[#167CD9] transition-colors"
          >
            Browse All Categories
          </Link>
        </div>
      </div>
    );
  }

  const canonicalUrl = `${SITE_ORIGIN}/categories/${category.slug || slug}`;
  const seoTitle = category.seoTitle?.trim() || `${category.name} eBooks in Kenya | MidusaElibrary`;
  const introText =
    category.description?.trim() ||
    `Explore curated ${category.name} eBooks on MidusaElibrary. Instant digital download in Kenya with automated M-PESA checkout.`;
  const seoDesc = (category.seoDescription?.trim() || introText).slice(0, 160);

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      ...buildSiteIdentityNodes(),
      {
        '@type': 'CollectionPage',
        name: `${category.name} eBooks`,
        description: seoDesc,
        url: canonicalUrl,
        isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: books.length,
          itemListElement: books.slice(0, 20).map((b, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `${SITE_ORIGIN}${getBookPath(b)}`,
            name: b.title,
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN },
          { '@type': 'ListItem', position: 2, name: 'Categories', item: `${SITE_ORIGIN}/categories` },
          { '@type': 'ListItem', position: 3, name: category.name, item: canonicalUrl },
        ],
      },
    ],
  };

  return (
    <div className="min-h-screen py-8 sm:py-12">
      <SEO
        title={seoTitle}
        description={seoDesc}
        canonical={canonicalUrl}
        ogImage={category.image_url || books[0]?.coverImage}
        schema={schema}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div>
          <Breadcrumb
            items={[
              { label: 'Categories', to: '/categories' },
              { label: category.name },
            ]}
            className="mb-4"
          />

          <div className="liquid-glass specular-sheen rounded-2xl p-6 sm:p-8 border border-white/80 shadow-sm">
            <Link
              to="/categories"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#1E90FF] mb-3"
            >
              <FiArrowLeft className="w-3.5 h-3.5" />
              <span>All Categories</span>
            </Link>

            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-slate-900 tracking-tight">
              {category.name} eBooks
            </h1>
            <p className="text-xs sm:text-sm md:text-base text-slate-600 mt-2 max-w-3xl leading-relaxed">
              {introText}
            </p>
          </div>
        </div>

        {/* Books Grid */}
        {books.length > 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5"
          >
            {books.map((book) => (
              <BookCard key={book.id} book={book} onAddToCart={addToCart} />
            ))}
          </motion.div>
        ) : (
          <div className="py-16 text-center bg-white rounded-2xl border border-slate-200/80">
            <p className="text-sm font-bold text-slate-800">No published books in {category.name} yet</p>
            <Link to="/library" className="text-xs text-[#1E90FF] font-semibold hover:underline mt-2 inline-block">
              Browse Full Library
            </Link>
          </div>
        )}

        {/* Internal Links to Other Categories */}
        {otherCategories.length > 0 && (
          <section className="pt-6 border-t border-slate-200/80">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">
              Explore More Categories
            </h2>
            <div className="flex flex-wrap gap-2">
              {otherCategories.map((c) => (
                <Link
                  key={c.id || c.name}
                  to={getCategoryPath(c)}
                  className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-[#1E90FF] hover:text-[#1E90FF] transition-colors"
                >
                  {c.name}
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
