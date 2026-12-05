import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';

const DEFAULT_ORIGIN = 'https://midusaelibrary.co.ke';
const DEFAULT_TITLE = "MidusaElibrary — Kenya's Best eBook Selling Platform | Instant M-PESA Delivery";
const DEFAULT_DESC = "Kenya's premier digital bookstore. Instant download of bestselling eBooks in Finance, Psychology, Self-Development, and Christianity via automated M-PESA checkout.";
const DEFAULT_KEYWORDS = "buy ebooks Kenya, M-PESA ebooks, digital bookstore Kenya, best personal finance ebooks, self improvement books pdf, psychology ebooks Nairobi, Christian books Kenya, instant download ebooks, affordable ebooks KSh, buy books online Kenya";
const DEFAULT_OG_IMAGE = 'https://midusaelibrary.co.ke/og-image.jpg';

export default function SEO({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESC,
  keywords = DEFAULT_KEYWORDS,
  canonical,
  ogImage = DEFAULT_OG_IMAGE,
  ogType = 'website',
  twitterCard = 'summary_large_image',
  noindex = false,
  schema = null,
}) {
  const location = useLocation();

  // Strip query params & hashes for clean canonical URLs
  const cleanPath = (location?.pathname || '/').replace(/\/+$/, '') || '/';
  const siteUrl = DEFAULT_ORIGIN;
  const canonicalUrl = canonical || (cleanPath === '/' ? siteUrl : `${siteUrl}${cleanPath}`);

  // Resolve absolute image URL
  let fullImageUrl = ogImage || DEFAULT_OG_IMAGE;
  if (!fullImageUrl.startsWith('http://') && !fullImageUrl.startsWith('https://')) {
    fullImageUrl = `${siteUrl}${fullImageUrl.startsWith('/') ? '' : '/'}${fullImageUrl}`;
  }

  const isNoindex = Boolean(noindex);

  return (
    <Helmet>
      {/* Primary Meta Tags */}
      <title>{title}</title>
      <meta name="title" content={title} />
      <meta name="description" content={description} />
      {keywords && <meta name="keywords" content={keywords} />}
      <link rel="canonical" href={canonicalUrl} />

      {/* Crawl Directives */}
      <meta
        name="robots"
        content={isNoindex ? 'noindex, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'}
      />
      <meta name="googlebot" content={isNoindex ? 'noindex, nofollow' : 'index, follow'} />

      {/* Open Graph / Facebook */}
      <meta property="og:type" content={ogType} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={fullImageUrl} />
      <meta property="og:image:secure_url" content={fullImageUrl} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={title} />
      <meta property="og:site_name" content="MidusaElibrary" />
      <meta property="og:locale" content="en_KE" />

      {/* Twitter Card */}
      <meta name="twitter:card" content={twitterCard} />
      <meta name="twitter:url" content={canonicalUrl} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={fullImageUrl} />
      <meta name="twitter:image:alt" content={title} />

      {/* Schema Markup (JSON-LD) */}
      {schema && (
        <script type="application/ld+json">
          {JSON.stringify(schema)}
        </script>
      )}
    </Helmet>
  );
}
