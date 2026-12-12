/**
 * Vercel Edge / Serverless Geolocation Endpoint (/api/geo)
 * Reads Vercel's native edge IP geolocation headers (0ms, zero external API calls,
 * private/no-store so every visitor receives their own real country & currency).
 */

const EUROZONE_COUNTRIES = new Set([
  'AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR',
  'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK',
]);

const COUNTRY_CURRENCY_MAP = {
  KE: { currency: 'KES', name: 'Kenya' },
  US: { currency: 'USD', name: 'United States' },
  GB: { currency: 'GBP', name: 'United Kingdom' },
  NG: { currency: 'NGN', name: 'Nigeria' },
  ZA: { currency: 'ZAR', name: 'South Africa' },
  UG: { currency: 'UGX', name: 'Uganda' },
  TZ: { currency: 'TZS', name: 'Tanzania' },
  RW: { currency: 'RWF', name: 'Rwanda' },
  GH: { currency: 'GHS', name: 'Ghana' },
  CA: { currency: 'CAD', name: 'Canada' },
  AU: { currency: 'AUD', name: 'Australia' },
  IN: { currency: 'INR', name: 'India' },
  AE: { currency: 'AED', name: 'United Arab Emirates' },
};

function resolveCountryCurrency(countryCode) {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!code || code.length !== 2 || code === 'XX') {
    return null;
  }
  if (COUNTRY_CURRENCY_MAP[code]) {
    return {
      countryCode: code,
      countryName: COUNTRY_CURRENCY_MAP[code].name,
      currency: COUNTRY_CURRENCY_MAP[code].currency,
    };
  }
  if (EUROZONE_COUNTRIES.has(code)) {
    return {
      countryCode: code,
      countryName: code,
      currency: 'EUR',
    };
  }
  return {
    countryCode: code,
    countryName: code,
    currency: 'USD',
  };
}

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('Vary', 'x-vercel-ip-country, cf-ipcountry');

  const rawCountry =
    req.headers['x-vercel-ip-country'] ||
    req.headers['cf-ipcountry'] ||
    req.headers['x-country-code'] ||
    '';

  const rawCity = req.headers['x-vercel-ip-city'] || '';
  const city = rawCity ? decodeURIComponent(String(rawCity)) : '';
  const resolved = resolveCountryCurrency(rawCountry);

  if (!resolved) {
    return res.status(200).json({
      detected: false,
      source: 'none',
      countryCode: '',
      countryName: '',
      city: '',
      currency: 'KES',
      isKenya: true,
    });
  }

  return res.status(200).json({
    detected: true,
    source: 'vercel-edge',
    countryCode: resolved.countryCode,
    countryName: resolved.countryName,
    city,
    currency: resolved.currency,
    isKenya: resolved.countryCode === 'KE',
  });
}
