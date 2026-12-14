import { API_BASE_URL, authHeader } from './client';
import { FALLBACK_EXCHANGE_RATES } from '../../utils/currency';

export interface PaystackPublicConfig {
  enabled: boolean;
  publicKey: string;
  mode: 'live' | 'test' | 'unconfigured';
  currency: string;
  channels: string[];
  supportedDisplayCurrencies: string[];
}

export interface PaymentPublicConfig {
  tillNumber?: string;
  storeNumber?: string;
  businessName?: string;
  transactionType?: string;
  mpesa?: {
    enabled: boolean;
    currency: string;
  };
  paystack: PaystackPublicConfig;
  exchangeRates: Record<string, number>;
  visitorGeo?: {
    detected: boolean;
    source: string;
    countryCode: string;
    countryName: string;
    city: string;
    currency: string;
    isKenya: boolean;
  } | null;
}

/**
 * Fetch public payment configuration (M-Pesa, International Paystack status, & live indicative FX rates)
 */
export async function getPaymentConfig(): Promise<PaymentPublicConfig> {
  try {
    const res = await fetch(`${API_BASE_URL}/payments/config`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      return {
        ...data,
        paystack: data.paystack || {
          enabled: false,
          publicKey: '',
          mode: 'unconfigured',
          currency: 'KES',
          channels: ['card', 'apple_pay', 'mobile_money', 'bank'],
          supportedDisplayCurrencies: ['KES', 'USD', 'EUR', 'GBP', 'NGN', 'ZAR', 'UGX', 'TZS'],
        },
        exchangeRates: data.exchangeRates || FALLBACK_EXCHANGE_RATES,
      };
    }
  } catch (err: any) {
    console.warn('Failed to fetch payment config:', err?.message);
  }
  return {
    tillNumber: '1820548',
    storeNumber: '1352040',
    businessName: 'MidusaElibrary',
    transactionType: 'CustomerBuyGoodsOnline',
    mpesa: { enabled: true, currency: 'KES' },
    paystack: {
      enabled: false,
      publicKey: '',
      mode: 'unconfigured',
      currency: 'KES',
      channels: ['card', 'apple_pay', 'mobile_money', 'bank'],
      supportedDisplayCurrencies: ['KES', 'USD', 'EUR', 'GBP', 'NGN', 'ZAR', 'UGX', 'TZS'],
    },
    exchangeRates: FALLBACK_EXCHANGE_RATES,
  };
}

/**
 * Validate customer M-Pesa receipt code in real time
 */
export async function validateMpesaReceipt(
  { orderId, receiptCode, phoneNumber }: { orderId?: string | null; receiptCode: string; phoneNumber?: string | null },
  token?: string
) {
  const res = await fetch(`${API_BASE_URL}/payments/validate-receipt`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token),
    },
    body: JSON.stringify({ orderId, receiptCode, phoneNumber }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to validate M-PESA receipt code');
  }
  return data;
}

/**
 * Verify a Paystack international transaction on return from hosted checkout
 */
export async function verifyPaystackPayment(reference: string, token?: string) {
  const res = await fetch(
    `${API_BASE_URL}/payments/paystack/verify/${encodeURIComponent(reference)}`,
    {
      headers: { ...authHeader(token) },
      cache: 'no-store',
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to verify Paystack payment');
  }
  return data.payment;
}

/**
 * Poll payment status by payment ID or CheckoutRequestID / Paystack reference
 */
export async function getPaymentStatus(
  paymentId: string,
  token?: string,
  guestOrderToken?: string | null
) {
  const res = await fetch(`${API_BASE_URL}/payments/status/${encodeURIComponent(paymentId)}`, {
    headers: {
      ...(token ? authHeader(token) : {}),
      ...(guestOrderToken ? { 'x-guest-order-token': guestOrderToken } : {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.payment;
}
