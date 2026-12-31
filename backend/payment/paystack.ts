import crypto from 'crypto';
import axios from 'axios';

const PAYSTACK_BASE_URL = 'https://api.paystack.co';

export const DEFAULT_EXCHANGE_RATES_FROM_KES: Record<string, number> = {
  KES: 1,
  USD: 0.00775,
  EUR: 0.00715,
  GBP: 0.0061,
  NGN: 12.1,
  ZAR: 0.142,
  UGX: 28.5,
  TZS: 20.4,
  RWF: 10.7,
  GHS: 0.118,
  CAD: 0.0108,
  AUD: 0.0119,
  INR: 0.655,
  AED: 0.0285,
};

export const SUPPORTED_DISPLAY_CURRENCIES = [
  'KES',
  'USD',
  'EUR',
  'GBP',
  'NGN',
  'ZAR',
  'UGX',
  'TZS',
  'RWF',
  'GHS',
  'CAD',
  'AUD',
  'INR',
  'AED',
] as const;

const EUROZONE_COUNTRIES = new Set([
  'AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR',
  'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK',
]);

const COUNTRY_CURRENCY_MAP: Record<string, { currency: string; name: string }> = {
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

export interface VisitorGeoResult {
  detected: boolean;
  source: 'edge-header' | 'ip-lookup' | 'fallback';
  countryCode: string;
  countryName: string;
  city: string;
  currency: string;
  isKenya: boolean;
}

const ipGeoCache = new Map<string, { value: VisitorGeoResult; timestamp: number }>();
const IP_GEO_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function mapCountryToGeo(
  countryCode: string,
  countryName?: string,
  city?: string,
  source: VisitorGeoResult['source'] = 'edge-header'
): VisitorGeoResult {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!code || code.length !== 2 || code === 'XX') {
    return {
      detected: false,
      source: 'fallback',
      countryCode: 'KE',
      countryName: 'Kenya',
      city: '',
      currency: 'KES',
      isKenya: true,
    };
  }

  let currency = 'USD';
  let resolvedName = countryName || code;
  if (COUNTRY_CURRENCY_MAP[code]) {
    currency = COUNTRY_CURRENCY_MAP[code].currency;
    resolvedName = countryName || COUNTRY_CURRENCY_MAP[code].name;
  } else if (EUROZONE_COUNTRIES.has(code)) {
    currency = 'EUR';
  }

  return {
    detected: true,
    source,
    countryCode: code,
    countryName: resolvedName,
    city: city || '',
    currency,
    isKenya: code === 'KE',
  };
}

function isPrivateOrLocalIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/, '').trim();
  if (!clean) return true;
  if (clean === '127.0.0.1' || clean === '::1' || clean === 'localhost') return true;
  if (clean.startsWith('10.') || clean.startsWith('192.168.') || clean.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(clean)) return true;
  return false;
}

/**
 * Explicit IP Geolocation resolver:
 * 1. Reads trusted edge/CDN country headers if present (0ms).
 * 2. Otherwise resolves the visitor's real public IP via ipwho.is (cached 12h per IP).
 */
export async function detectVisitorGeo(req?: any): Promise<VisitorGeoResult> {
  const headers = req?.headers || {};

  // 1. Check edge proxy headers (Vercel / Cloudflare / Render / Fastly)
  const headerCountry = String(
    headers['x-vercel-ip-country'] ||
      headers['cf-ipcountry'] ||
      headers['x-country-code'] ||
      ''
  )
    .trim()
    .toUpperCase();

  if (headerCountry && headerCountry.length === 2 && headerCountry !== 'XX') {
    const rawCity = headers['x-vercel-ip-city'] ? String(headers['x-vercel-ip-city']) : '';
    let decodedCity = '';
    try {
      decodedCity = rawCity ? decodeURIComponent(rawCity) : '';
    } catch {
      decodedCity = rawCity;
    }
    return mapCountryToGeo(headerCountry, undefined, decodedCity, 'edge-header');
  }

  // 2. Extract real public client IP from X-Forwarded-For / req.ip
  const xff = String(headers['x-forwarded-for'] || '');
  const clientIp = (xff.split(',')[0] || req?.ip || req?.socket?.remoteAddress || '')
    .replace(/^::ffff:/, '')
    .trim();

  if (clientIp && !isPrivateOrLocalIp(clientIp)) {
    const cached = ipGeoCache.get(clientIp);
    if (cached && Date.now() - cached.timestamp < IP_GEO_TTL_MS) {
      return cached.value;
    }

    try {
      const res = await axios.get(`https://ipwho.is/${encodeURIComponent(clientIp)}`, {
        timeout: 2500,
      });
      if (res.data?.success && res.data?.country_code) {
        const result = mapCountryToGeo(
          res.data.country_code,
          res.data.country,
          res.data.city,
          'ip-lookup'
        );
        if (ipGeoCache.size > 5000) ipGeoCache.clear();
        ipGeoCache.set(clientIp, { value: result, timestamp: Date.now() });
        return result;
      }
    } catch {
      // Fallback safely without blocking checkout
    }
  }

  return {
    detected: false,
    source: 'fallback',
    countryCode: 'KE',
    countryName: 'Kenya',
    city: '',
    currency: 'KES',
    isKenya: true,
  };
}

export const DEFAULT_PAYSTACK_CHANNELS = [
  'card',
  'mobile_money',
  'bank',
] as const;

export const INTERNATIONAL_PAYSTACK_CHANNELS = ['card'] as const;

let cachedRates: Record<string, number> | null = null;
let cachedRatesAt = 0;
const RATES_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface PaystackConfigStatus {
  enabled: boolean;
  comingSoon: boolean;
  publicKey: string;
  mode: 'live' | 'test' | 'unconfigured';
  currency: string;
  usdEnabled: boolean;
  usdMinAmount: number;
  supportedCurrencies: string[];
  channels: string[];
  supportedDisplayCurrencies: string[];
}

export interface PaystackInitParams {
  email: string;
  amountMajor: number;
  reference: string;
  callbackUrl: string;
  currency?: string;
  channels?: string[];
  metadata?: Record<string, any>;
}

export interface PaystackInitResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  currency: string;
  amountSubunit: number;
}

export interface PaystackVerifiedTransaction {
  id: number | string;
  status: string;
  reference: string;
  amountSubunit: number;
  amountMajor: number;
  currency: string;
  channel: string;
  paidAt: string | null;
  gatewayResponse: string;
  customerEmail: string;
  authorization?: {
    cardType?: string;
    last4?: string;
    bank?: string;
    countryCode?: string;
    brand?: string;
  };
  metadata?: Record<string, any>;
  raw: Record<string, any>;
}

function getSecretKey(): string {
  return (process.env.PAYSTACK_SECRET_KEY || '').trim();
}

function getPublicKey(): string {
  return (process.env.PAYSTACK_PUBLIC_KEY || '').trim();
}

export function getPaystackCurrency(): string {
  return (process.env.PAYSTACK_CURRENCY || 'KES').trim().toUpperCase();
}

export function isPaystackUsdEnabled(): boolean {
  if (getPaystackCurrency() === 'USD') return true;
  return String(process.env.PAYSTACK_ENABLE_USD || '').trim().toLowerCase() === 'true';
}

export function getPaystackUsdMinAmount(): number {
  const configured = Number(process.env.PAYSTACK_USD_MIN_AMOUNT);
  return Number.isFinite(configured) && configured > 0 ? configured : 1;
}

export function getPaystackSupportedCurrencies(): string[] {
  const base = getPaystackCurrency();
  if (isPaystackUsdEnabled()) {
    return Array.from(new Set([base, 'USD']));
  }
  return [base];
}

/**
 * Resolve Paystack channels for a transaction:
 * - USD and non-Kenyan buyers are restricted to international cards ('card') so they
 *   are not shown Kenya-only mobile money options (e.g. M-Pesa / Airtel Money Kenya).
 * - Kenyan KES buyers get full local channels (card, mobile_money, bank).
 */
export function resolvePaystackChannels(
  currency?: string,
  countryCode?: string | null
): string[] {
  const upperCurrency = String(currency || getPaystackCurrency()).trim().toUpperCase();
  const upperCountry = countryCode ? String(countryCode).trim().toUpperCase() : '';
  if (upperCurrency === 'USD' || (upperCountry && upperCountry !== 'KE')) {
    return [...INTERNATIONAL_PAYSTACK_CHANNELS];
  }
  return [...DEFAULT_PAYSTACK_CHANNELS];
}

/**
 * Convert a KES amount to USD using live or baseline exchange rates (2 decimal places).
 */
export function convertKesToUsd(
  amountKes: number,
  rates?: Record<string, number> | null
): number {
  const num = Number(amountKes);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Invalid KES amount for USD conversion');
  }
  const usdRate = Number(rates?.USD) || DEFAULT_EXCHANGE_RATES_FROM_KES.USD;
  return Number((num * usdRate).toFixed(2));
}

export function getPaystackCallbackUrl(): string {
  const configured = (process.env.PAYSTACK_CALLBACK_URL || '').trim();
  if (configured) return configured;
  const frontendOrigin = (
    process.env.FRONTEND_URL ||
    process.env.SITE_URL ||
    'https://midusaelibrary.co.ke'
  )
    .trim()
    .replace(/\/+$/, '');
  return `${frontendOrigin}/checkout`;
}

/**
 * Validate a client-supplied callbackUrl against trusted origins to prevent open redirects.
 * Falls back to getPaystackCallbackUrl() if missing or untrusted.
 */
export function sanitizePaystackCallbackUrl(rawUrl?: string | null): string {
  const fallback = getPaystackCallbackUrl();
  if (!rawUrl || typeof rawUrl !== 'string') return fallback;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallback;
    }
    const origin = parsed.origin.replace(/\/+$/, '');
    const allowedOrigins = [
      'https://midusaelibrary.co.ke',
      'https://www.midusaelibrary.co.ke',
      'https://midusaelibrary.vercel.app',
      'https://midusa-elibrary.vercel.app',
      ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL.trim().replace(/\/+$/, '')] : []),
      ...(process.env.SITE_URL ? [process.env.SITE_URL.trim().replace(/\/+$/, '')] : []),
    ];
    const isTrusted =
      allowedOrigins.includes(origin) ||
      /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

    return isTrusted ? parsed.toString() : fallback;
  } catch {
    return fallback;
  }
}

export function isPaystackConfigured(): boolean {
  const secret = getSecretKey();
  return Boolean(secret && (secret.startsWith('sk_live_') || secret.startsWith('sk_test_')));
}

export function isInternationalPaymentsEnabled(): boolean {
  if (String(process.env.ENABLE_INTERNATIONAL_PAYMENTS || '').trim().toLowerCase() === 'false') {
    return false;
  }
  return isPaystackConfigured();
}

export function getPaystackPublicConfig(): PaystackConfigStatus {
  const secret = getSecretKey();
  const publicKey = getPublicKey();
  const configured = isPaystackConfigured();
  const enabled = isInternationalPaymentsEnabled();
  const mode: 'live' | 'test' | 'unconfigured' = !configured
    ? 'unconfigured'
    : secret.startsWith('sk_live_')
    ? 'live'
    : 'test';

  return {
    enabled,
    comingSoon: !enabled,
    publicKey: enabled ? publicKey : '',
    mode,
    currency: getPaystackCurrency(),
    usdEnabled: enabled && isPaystackUsdEnabled(),
    usdMinAmount: getPaystackUsdMinAmount(),
    supportedCurrencies: getPaystackSupportedCurrencies(),
    channels: [...DEFAULT_PAYSTACK_CHANNELS],
    supportedDisplayCurrencies: [...SUPPORTED_DISPLAY_CURRENCIES],
  };
}

/**
 * Generates a unique, traceable Paystack transaction reference.
 */
export function generatePaystackReference(orderId?: string | null): string {
  const orderTag = orderId
    ? String(orderId).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()
    : 'ORD';
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MEL-${orderTag}-${Date.now()}-${rand}`;
}

/**
 * Converts a major currency amount (e.g. KES 95) into Paystack's integer subunit (9500).
 */
export function toSubunit(amountMajor: number): number {
  const num = Number(amountMajor);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Invalid payment amount');
  }
  return Math.round(num * 100);
}

/**
 * Initialize a Paystack hosted transaction.
 */
export async function initializeTransaction(
  params: PaystackInitParams
): Promise<PaystackInitResult> {
  const secretKey = getSecretKey();
  if (!isPaystackConfigured()) {
    throw new Error(
      'International Paystack payments are not configured yet. Please add PAYSTACK_SECRET_KEY on the server.'
    );
  }

  const email = String(params.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('A valid email address is required for international card & Paystack payments.');
  }

  const currency = (params.currency || getPaystackCurrency()).toUpperCase();
  const amountSubunit = toSubunit(params.amountMajor);
  const channels =
    Array.isArray(params.channels) && params.channels.length > 0
      ? params.channels
      : [...DEFAULT_PAYSTACK_CHANNELS];

  try {
    const response = await axios.post(
      `${PAYSTACK_BASE_URL}/transaction/initialize`,
      {
        email,
        amount: amountSubunit,
        currency,
        reference: params.reference,
        callback_url: sanitizePaystackCallbackUrl(params.callbackUrl),
        channels,
        metadata: {
          source: 'midusaelibrary',
          ...(params.metadata || {}),
        },
      },
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );

    const body = response.data;
    if (!body?.status || !body?.data?.authorization_url) {
      throw new Error(body?.message || 'Paystack failed to initialize payment session');
    }

    return {
      authorizationUrl: body.data.authorization_url,
      accessCode: body.data.access_code,
      reference: body.data.reference || params.reference,
      currency,
      amountSubunit,
    };
  } catch (err: any) {
    const apiMessage = err?.response?.data?.message || err?.message || 'Paystack initialization failed';
    throw new Error(apiMessage);
  }
}

/**
 * Authoritatively verify a Paystack transaction by reference.
 */
export async function verifyTransaction(reference: string): Promise<PaystackVerifiedTransaction> {
  const secretKey = getSecretKey();
  if (!isPaystackConfigured()) {
    throw new Error('Paystack is not configured on the server.');
  }

  const cleanRef = String(reference || '').trim();
  if (!cleanRef) {
    throw new Error('Paystack transaction reference is required.');
  }

  try {
    const response = await axios.get(
      `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(cleanRef)}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
        timeout: 15000,
      }
    );

    const body = response.data;
    if (!body?.status || !body?.data) {
      throw new Error(body?.message || 'Unable to verify Paystack transaction');
    }

    const tx = body.data;
    const amountSubunit = Number(tx.amount) || 0;

    return {
      id: tx.id,
      status: String(tx.status || '').toLowerCase(),
      reference: String(tx.reference || cleanRef),
      amountSubunit,
      amountMajor: Number((amountSubunit / 100).toFixed(2)),
      currency: String(tx.currency || 'KES').toUpperCase(),
      channel: String(tx.channel || 'card'),
      paidAt: tx.paid_at || tx.transaction_date || null,
      gatewayResponse: String(tx.gateway_response || ''),
      customerEmail: String(tx.customer?.email || ''),
      authorization: tx.authorization
        ? {
            cardType: tx.authorization.card_type,
            last4: tx.authorization.last4,
            bank: tx.authorization.bank,
            countryCode: tx.authorization.country_code,
            brand: tx.authorization.brand,
          }
        : undefined,
      metadata: tx.metadata || {},
      raw: tx,
    };
  } catch (err: any) {
    const apiMessage = err?.response?.data?.message || err?.message || 'Paystack verification failed';
    throw new Error(apiMessage);
  }
}

/**
 * Constant-time cryptographic HMAC-SHA512 verification for Paystack webhooks.
 */
export function verifyWebhookSignature(
  rawBody: Buffer | string | undefined,
  signatureHeader: string | undefined
): boolean {
  const secretKey = getSecretKey();
  if (!secretKey || !rawBody || !signatureHeader) {
    return false;
  }

  try {
    const computedHex = crypto
      .createHmac('sha512', secretKey)
      .update(rawBody)
      .digest('hex');

    const sigBuf = Buffer.from(String(signatureHeader).trim(), 'utf8');
    const compBuf = Buffer.from(computedHex, 'utf8');

    if (sigBuf.length !== compBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(sigBuf, compBuf);
  } catch {
    return false;
  }
}

/**
 * Fetches live indicative FX conversion rates from KES to major international currencies.
 * Cached for 6 hours with resilient fallback so checkout never blocks on external FX APIs.
 */
export async function getIndicativeExchangeRates(): Promise<Record<string, number>> {
  const now = Date.now();
  if (cachedRates && now - cachedRatesAt < RATES_TTL_MS) {
    return cachedRates;
  }

  try {
    const res = await axios.get('https://open.er-api.com/v6/latest/KES', {
      timeout: 3000,
    });
    const apiRates = res.data?.rates;
    if (apiRates && typeof apiRates === 'object') {
      const filtered: Record<string, number> = { KES: 1 };
      for (const code of SUPPORTED_DISPLAY_CURRENCIES) {
        if (code === 'KES') continue;
        const rate = Number(apiRates[code]);
        filtered[code] =
          Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_EXCHANGE_RATES_FROM_KES[code];
      }
      cachedRates = filtered;
      cachedRatesAt = now;
      return filtered;
    }
  } catch {
    // Silent fallback to resilient baseline rates
  }

  return { ...DEFAULT_EXCHANGE_RATES_FROM_KES };
}

export default {
  initializeTransaction,
  verifyTransaction,
  verifyWebhookSignature,
  generatePaystackReference,
  toSubunit,
  isPaystackConfigured,
  isInternationalPaymentsEnabled,
  getPaystackPublicConfig,
  getPaystackCurrency,
  isPaystackUsdEnabled,
  getPaystackUsdMinAmount,
  getPaystackSupportedCurrencies,
  resolvePaystackChannels,
  convertKesToUsd,
  getPaystackCallbackUrl,
  getIndicativeExchangeRates,
  detectVisitorGeo,
};
