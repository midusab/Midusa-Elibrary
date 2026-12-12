import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';

const DEFAULT_ORIGIN = 'https://midusaelibrary.co.ke';
const DEFAULT_TITLE = "M-PESA eBooks Kenya — Kenyan eBooks for Sale (KES 80–105) | MidusaElibrary";
const DEFAULT_DESC = "Buy Kenyan eBooks for sale from KES 80–105 — more affordable than any second hand book store. Instant PDF download via M-PESA: The Alchemist, Dopamine Discipline, The Let Them Theory & more.";
const DEFAULT_KEYWORDS = "m-pesa ebooks, ebooks for sale, kenyan ebooks, affordable ebooks Kenya, second hand book store alternative, old book sales near me, The Alchemist ebook, The Dopamine Discipline pdf, The Let Them Theory ebook, instant download ebooks KSh";
const DEFAULT_OG_IMAGE = 'https://midusaelibrary.co.ke/og-image.jpg';

export interface SEOProps {
  title?: string;
  description?: string;
  keywords?: string;
  canonical?: string;
  ogImage?: string;
  ogType?: string;
  twitterCard?: string;
  noindex?: boolean;
  schema?: Record<string, unknown> | null;
}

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
}: SEOProps) {
  const location = useLocation();

  const cleanPath = (location?.pathname || '/').replace(/\/+$/, '') || '/';
  const siteUrl = DEFAULT_ORIGIN;
  const canonicalUrl = canonical || (cleanPath === '/' ? `${siteUrl}/` : `${siteUrl}${cleanPath}`);

  let fullImageUrl = ogImage || DEFAULT_OG_IMAGE;
  if (!fullImageUrl.startsWith('http://') && !fullImageUrl.startsWith('https://')) {
    fullImageUrl = `${siteUrl}${fullImageUrl.startsWith('/') ? '' : '/'}${fullImageUrl}`;
  }

  const isNoindex = Boolean(noindex);

  return (
    <Helmet>
      <title>{title}</title>
      <meta name="title" content={title} />
      <meta name="description" content={description} />
      {keywords && <meta name="keywords" content={keywords} />}
      <link rel="canonical" href={canonicalUrl} />

      <meta
        name="robots"
        content={isNoindex ? 'noindex, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'}
      />
      <meta name="googlebot" content={isNoindex ? 'noindex, nofollow' : 'index, follow'} />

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

      <meta name="twitter:card" content={twitterCard} />
      <meta name="twitter:url" content={canonicalUrl} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={fullImageUrl} />
      <meta name="twitter:image:alt" content={title} />

      {schema && (
        <script type="application/ld+json">
          {JSON.stringify(schema)}
        </script>
      )}
    </Helmet>
  );
}
