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
] as const;

export const DEFAULT_PAYSTACK_CHANNELS = [
  'card',
  'apple_pay',
  'mobile_money',
  'bank',
] as const;

let cachedRates: Record<string, number> | null = null;
let cachedRatesAt = 0;
const RATES_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface PaystackConfigStatus {
  enabled: boolean;
  publicKey: string;
  mode: 'live' | 'test' | 'unconfigured';
  currency: string;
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

export function isPaystackConfigured(): boolean {
  const secret = getSecretKey();
  return Boolean(secret && (secret.startsWith('sk_live_') || secret.startsWith('sk_test_')));
}

export function getPaystackPublicConfig(): PaystackConfigStatus {
  const secret = getSecretKey();
  const publicKey = getPublicKey();
  const enabled = isPaystackConfigured();
  const mode: 'live' | 'test' | 'unconfigured' = !enabled
    ? 'unconfigured'
    : secret.startsWith('sk_live_')
    ? 'live'
    : 'test';

  return {
    enabled,
    publicKey,
    mode,
    currency: getPaystackCurrency(),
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
        callback_url: params.callbackUrl || getPaystackCallbackUrl(),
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
  getPaystackPublicConfig,
  getPaystackCurrency,
  getPaystackCallbackUrl,
  getIndicativeExchangeRates,
};
