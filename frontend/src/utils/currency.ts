export interface DisplayCurrencyOption {
  code: string;
  symbol: string;
  label: string;
  countryHint: string;
  decimals: number;
}

export const DISPLAY_CURRENCIES: DisplayCurrencyOption[] = [
  { code: 'KES', symbol: 'KSh ', label: 'KES · Kenyan Shilling', countryHint: 'KE', decimals: 0 },
  { code: 'USD', symbol: '$', label: 'USD · US Dollar', countryHint: 'US', decimals: 2 },
  { code: 'GBP', symbol: '£', label: 'GBP · British Pound', countryHint: 'GB', decimals: 2 },
  { code: 'EUR', symbol: '€', label: 'EUR · Euro', countryHint: 'EU', decimals: 2 },
  { code: 'NGN', symbol: '₦', label: 'NGN · Nigerian Naira', countryHint: 'NG', decimals: 0 },
  { code: 'ZAR', symbol: 'R', label: 'ZAR · South African Rand', countryHint: 'ZA', decimals: 2 },
  { code: 'UGX', symbol: 'USh ', label: 'UGX · Ugandan Shilling', countryHint: 'UG', decimals: 0 },
  { code: 'TZS', symbol: 'TSh ', label: 'TZS · Tanzanian Shilling', countryHint: 'TZ', decimals: 0 },
  { code: 'RWF', symbol: 'RF ', label: 'RWF · Rwandan Franc', countryHint: 'RW', decimals: 0 },
  { code: 'GHS', symbol: 'GH₵', label: 'GHS · Ghanaian Cedi', countryHint: 'GH', decimals: 2 },
  { code: 'CAD', symbol: 'C$', label: 'CAD · Canadian Dollar', countryHint: 'CA', decimals: 2 },
  { code: 'AUD', symbol: 'A$', label: 'AUD · Australian Dollar', countryHint: 'AU', decimals: 2 },
  { code: 'INR', symbol: '₹', label: 'INR · Indian Rupee', countryHint: 'IN', decimals: 0 },
  { code: 'AED', symbol: 'AED ', label: 'AED · UAE Dirham', countryHint: 'AE', decimals: 2 },
];

export const FALLBACK_EXCHANGE_RATES: Record<string, number> = {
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

/**
 * Authoritative currency formatter for Kenyan Shillings (KES / KSh).
 * Used for Admin views, backend receipts, and KES settlement amounts.
 */
export function formatPrice(amount: number | string | null | undefined): string {
  if (amount === undefined || amount === null || Number.isNaN(Number(amount))) {
    return 'KSh 0';
  }

  const num = Math.round(Number(amount));
  return `KSh ${num.toLocaleString()}`;
}

/**
 * Compact storefront formatter converting a KES catalog price into the visitor's active currency.
 * Examples: KSh 95, $0.74, £0.58, €0.68, ₦1,150, USh 2,708
 */
export function formatLocalCurrency(
  amountKes: number | string | null | undefined,
  currencyCode: string,
  rates: Record<string, number> = FALLBACK_EXCHANGE_RATES
): string {
  if (amountKes === undefined || amountKes === null || Number.isNaN(Number(amountKes))) {
    return formatPrice(0);
  }

  const numericKes = Number(amountKes);
  const code = String(currencyCode || 'KES').toUpperCase();
  if (code === 'KES') return formatPrice(numericKes);

  const option = DISPLAY_CURRENCIES.find((c) => c.code === code);
  const rate = rates[code] || FALLBACK_EXCHANGE_RATES[code];
  if (!option || !rate || !Number.isFinite(numericKes)) {
    return formatPrice(numericKes);
  }

  const converted = numericKes * rate;
  const formatted =
    option.decimals === 0
      ? Math.round(converted).toLocaleString()
      : converted.toFixed(option.decimals);

  return `${option.symbol}${formatted}`;
}

/**
 * Explicit currency estimate with ISO code (e.g. "$0.74 USD") for Checkout transparency.
 */
export function formatCurrencyEstimate(
  amountKes: number,
  currencyCode: string,
  rates: Record<string, number> = FALLBACK_EXCHANGE_RATES
): string {
  const code = String(currencyCode || 'USD').toUpperCase();
  if (code === 'KES') return formatPrice(amountKes);
  const compact = formatLocalCurrency(amountKes, code, rates);
  return compact.includes(code) ? compact : `${compact} ${code}`;
}

/**
 * Timezone fallback used ONLY when edge & IP geolocation headers are unavailable (e.g. offline localhost).
 */
export function detectRegionalPaymentPreference(): {
  isLikelyKenya: boolean;
  countryCode: string;
  countryName: string;
  suggestedCurrency: string;
} {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz === 'Africa/Nairobi') {
      return { isLikelyKenya: true, countryCode: 'KE', countryName: 'Kenya', suggestedCurrency: 'KES' };
    }
    if (tz === 'Europe/London') {
      return { isLikelyKenya: false, countryCode: 'GB', countryName: 'United Kingdom', suggestedCurrency: 'GBP' };
    }
    if (tz.startsWith('Europe/')) {
      return { isLikelyKenya: false, countryCode: 'EU', countryName: 'Europe', suggestedCurrency: 'EUR' };
    }
    if (tz === 'Africa/Lagos') {
      return { isLikelyKenya: false, countryCode: 'NG', countryName: 'Nigeria', suggestedCurrency: 'NGN' };
    }
    if (tz === 'Africa/Johannesburg') {
      return { isLikelyKenya: false, countryCode: 'ZA', countryName: 'South Africa', suggestedCurrency: 'ZAR' };
    }
    if (tz === 'Africa/Kampala') {
      return { isLikelyKenya: false, countryCode: 'UG', countryName: 'Uganda', suggestedCurrency: 'UGX' };
    }
    if (tz === 'Africa/Dar_es_Salaam') {
      return { isLikelyKenya: false, countryCode: 'TZ', countryName: 'Tanzania', suggestedCurrency: 'TZS' };
    }
    if (tz === 'Africa/Kigali') {
      return { isLikelyKenya: false, countryCode: 'RW', countryName: 'Rwanda', suggestedCurrency: 'RWF' };
    }
    if (tz === 'Africa/Accra') {
      return { isLikelyKenya: false, countryCode: 'GH', countryName: 'Ghana', suggestedCurrency: 'GHS' };
    }
    if (tz.startsWith('America/Toronto') || tz.startsWith('America/Vancouver')) {
      return { isLikelyKenya: false, countryCode: 'CA', countryName: 'Canada', suggestedCurrency: 'CAD' };
    }
    if (tz.startsWith('Australia/')) {
      return { isLikelyKenya: false, countryCode: 'AU', countryName: 'Australia', suggestedCurrency: 'AUD' };
    }
    if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') {
      return { isLikelyKenya: false, countryCode: 'IN', countryName: 'India', suggestedCurrency: 'INR' };
    }
    if (tz === 'Asia/Dubai') {
      return { isLikelyKenya: false, countryCode: 'AE', countryName: 'UAE', suggestedCurrency: 'AED' };
    }
    if (tz) {
      return { isLikelyKenya: false, countryCode: 'US', countryName: 'International', suggestedCurrency: 'USD' };
    }
  } catch {
    // Fallback safely to Kenya default
  }
  return { isLikelyKenya: true, countryCode: 'KE', countryName: 'Kenya', suggestedCurrency: 'KES' };
}
