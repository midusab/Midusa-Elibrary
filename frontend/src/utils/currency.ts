export interface DisplayCurrencyOption {
  code: string;
  symbol: string;
  label: string;
  decimals: number;
}

export const DISPLAY_CURRENCIES: DisplayCurrencyOption[] = [
  { code: 'USD', symbol: '$', label: 'USD · US Dollar', decimals: 2 },
  { code: 'EUR', symbol: '€', label: 'EUR · Euro', decimals: 2 },
  { code: 'GBP', symbol: '£', label: 'GBP · British Pound', decimals: 2 },
  { code: 'NGN', symbol: '₦', label: 'NGN · Nigerian Naira', decimals: 0 },
  { code: 'ZAR', symbol: 'R', label: 'ZAR · South African Rand', decimals: 2 },
  { code: 'UGX', symbol: 'USh ', label: 'UGX · Ugandan Shilling', decimals: 0 },
  { code: 'TZS', symbol: 'TSh ', label: 'TZS · Tanzanian Shilling', decimals: 0 },
  { code: 'KES', symbol: 'KSh ', label: 'KES · Kenyan Shilling', decimals: 0 },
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
};

/**
 * Currency formatter for Kenyan Shillings (KES / KSh)
 */
export function formatPrice(amount: number | string | null | undefined): string {
  if (amount === undefined || amount === null || Number.isNaN(Number(amount))) {
    return 'KSh 0';
  }

  const num = Math.round(Number(amount));
  return `KSh ${num.toLocaleString()}`;
}

/**
 * Formats an indicative international currency estimate from a KES amount.
 * Paystack settles authoritatively in KES; the cardholder's bank converts cleanly.
 */
export function formatCurrencyEstimate(
  amountKes: number,
  currencyCode: string,
  rates: Record<string, number> = FALLBACK_EXCHANGE_RATES
): string {
  const code = String(currencyCode || 'USD').toUpperCase();
  if (code === 'KES') return formatPrice(amountKes);

  const option = DISPLAY_CURRENCIES.find((c) => c.code === code);
  const rate = rates[code] || FALLBACK_EXCHANGE_RATES[code];
  if (!option || !rate || !Number.isFinite(amountKes)) {
    return formatPrice(amountKes);
  }

  const converted = amountKes * rate;
  const formatted =
    option.decimals === 0
      ? Math.round(converted).toLocaleString()
      : converted.toFixed(option.decimals);

  return `${option.symbol}${formatted} ${code}`;
}

/**
 * Detects whether the visitor appears to be in Kenya or international based on browser timezone,
 * returning a suggested display currency and default payment tab.
 */
export function detectRegionalPaymentPreference(): {
  isLikelyKenya: boolean;
  suggestedCurrency: string;
} {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz === 'Africa/Nairobi') {
      return { isLikelyKenya: true, suggestedCurrency: 'USD' };
    }
    if (tz.startsWith('Europe/London')) {
      return { isLikelyKenya: false, suggestedCurrency: 'GBP' };
    }
    if (tz.startsWith('Europe/')) {
      return { isLikelyKenya: false, suggestedCurrency: 'EUR' };
    }
    if (tz === 'Africa/Lagos') {
      return { isLikelyKenya: false, suggestedCurrency: 'NGN' };
    }
    if (tz === 'Africa/Johannesburg') {
      return { isLikelyKenya: false, suggestedCurrency: 'ZAR' };
    }
    if (tz === 'Africa/Kampala') {
      return { isLikelyKenya: false, suggestedCurrency: 'UGX' };
    }
    if (tz === 'Africa/Dar_es_Salaam') {
      return { isLikelyKenya: false, suggestedCurrency: 'TZS' };
    }
    if (tz) {
      return { isLikelyKenya: false, suggestedCurrency: 'USD' };
    }
  } catch {
    // Fallback safely to Kenya default
  }
  return { isLikelyKenya: true, suggestedCurrency: 'USD' };
}
