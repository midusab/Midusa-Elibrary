import { API_BASE_URL, authHeader } from './client';
import { FALLBACK_EXCHANGE_RATES } from '../../utils/currency';

export interface PaystackPublicConfig {
  enabled: boolean;
  publicKey: string;
  mode: 'live' | 'test' | 'unconfigured';
  currency: string;
  usdEnabled?: boolean;
  usdMinAmount?: number;
  supportedCurrencies?: string[];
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
          usdEnabled: false,
          usdMinAmount: 1,
          supportedCurrencies: ['KES'],
          channels: ['card', 'mobile_money', 'bank'],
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
      usdEnabled: false,
      usdMinAmount: 1,
      supportedCurrencies: ['KES'],
      channels: ['card', 'mobile_money', 'bank'],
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
export async function verifyPaystackPayment(
  reference: string,
  token?: string,
  guestOrderToken?: string | null
) {
  const res = await fetch(
    `${API_BASE_URL}/payments/paystack/verify/${encodeURIComponent(reference)}`,
    {
      headers: {
        ...authHeader(token),
        ...(guestOrderToken ? { 'x-guest-order-token': guestOrderToken } : {}),
      },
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

export interface AdminPaymentChannelStats {
  totalCount: number;
  completedCount: number;
  pendingCount: number;
  failedCount: number;
  totalRevenue: number;
}

export interface AdminPaymentsSummary {
  mpesa: AdminPaymentChannelStats;
  paystack: AdminPaymentChannelStats;
  overall: AdminPaymentChannelStats;
}

export interface AdminPaymentLocation {
  location?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  countryCode?: string | null;
  ipAddress?: string | null;
}

export interface AdminPaymentRecord {
  id: string;
  order_id?: string | null;
  user_id?: string | null;
  amount: number;
  currency: string;
  payment_method: string;
  channel: 'mpesa' | 'paystack';
  channelLabel: string;
  status: string;
  phone_number?: string | null;
  mpesa_receipt_number?: string | null;
  checkout_request_id?: string | null;
  reference?: string | null;
  result_desc?: string | null;
  transaction_date?: string | null;
  created_at: string;
  location?: AdminPaymentLocation | null;
  user?: {
    id: string;
    fullname?: string;
    email?: string;
  } | null;
  order?: {
    id: string;
    amount: number;
    status: string;
    items: Array<{
      bookId?: string | null;
      quantity: number;
      price: number;
      book?: {
        id: string;
        title: string;
        author: string;
      } | null;
    }>;
  } | null;
}

/**
 * Fetch all payments for Admin (with optional channel & status filtering and M-Pesa Till vs Paystack summary)
 */
export async function getAdminPayments(
  token?: string,
  params: {
    page?: number;
    limit?: number;
    status?: string;
    channel?: 'all' | 'mpesa' | 'paystack';
  } = {}
): Promise<{
  payments: AdminPaymentRecord[];
  summary: AdminPaymentsSummary;
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const emptyStats: AdminPaymentChannelStats = {
    totalCount: 0,
    completedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    totalRevenue: 0,
  };
  const fallback = {
    payments: [] as AdminPaymentRecord[],
    summary: {
      mpesa: { ...emptyStats },
      paystack: { ...emptyStats },
      overall: { ...emptyStats },
    },
    pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
  };

  try {
    const query = new URLSearchParams();
    if (params.page) query.append('page', String(params.page));
    if (params.limit) query.append('limit', String(params.limit));
    if (params.status && params.status !== 'all') query.append('status', params.status);
    if (params.channel && params.channel !== 'all') query.append('channel', params.channel);

    const qs = query.toString();
    const res = await fetch(`${API_BASE_URL}/payments/admin/all${qs ? `?${qs}` : ''}`, {
      headers: {
        ...authHeader(token),
      },
      cache: 'no-store',
    });

    if (!res.ok) return fallback;
    const data = await res.json();
    return {
      payments: Array.isArray(data.payments) ? data.payments : [],
      summary: data.summary || fallback.summary,
      pagination: data.pagination || fallback.pagination,
    };
  } catch (err) {
    console.error('Error fetching admin payments:', err);
    return fallback;
  }
}
