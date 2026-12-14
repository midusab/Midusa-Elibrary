import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';
import {
  FALLBACK_EXCHANGE_RATES,
  formatPrice as formatKesPrice,
} from '../utils/currency';
import type { PaymentPublicConfig } from '../services/api/paymentsApi';

export interface GeoDetectionState {
  countryCode: string;
  countryName: string;
  city: string;
  detectedCurrency: string;
  isKenya: boolean;
  detected: boolean;
  source: 'vercel-edge' | 'backend-ip' | 'timezone' | 'default';
}

export interface CurrencyContextValue {
  currency: string;
  detectedCurrency: string;
  countryCode: string;
  countryName: string;
  city: string;
  isKenya: boolean;
  geoDetected: boolean;
  geoSource: GeoDetectionState['source'];
  isManualOverride: boolean;
  rates: Record<string, number>;
  paymentConfig: PaymentPublicConfig | null;
  setCurrency: (currencyCode: string) => void;
  resetToAutoGeo: () => void;
  formatPrice: (amountKes: number | string | null | undefined) => string;
  formatKes: (amountKes: number | string | null | undefined) => string;
  formatEstimate: (amountKes: number, overrideCode?: string) => string;
}

const KES_LOCKED_VALUE: CurrencyContextValue = {
  currency: 'KES',
  detectedCurrency: 'KES',
  countryCode: 'KE',
  countryName: 'Kenya',
  city: '',
  isKenya: true,
  geoDetected: true,
  geoSource: 'default',
  isManualOverride: false,
  rates: FALLBACK_EXCHANGE_RATES,
  paymentConfig: null,
  setCurrency: () => {},
  resetToAutoGeo: () => {},
  formatPrice: formatKesPrice,
  formatKes: formatKesPrice,
  formatEstimate: (amt) => formatKesPrice(amt),
};

const CurrencyContext = createContext<CurrencyContextValue>(KES_LOCKED_VALUE);

/**
 * Storefront currency provider locked strictly to Kenyan Shillings (KES).
 * Multi-currency selector archived per store preference.
 */
export function CurrencyProvider({ children }: { children: ReactNode }) {
  const value = useMemo<CurrencyContextValue>(() => KES_LOCKED_VALUE, []);

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCurrency() {
  return useContext(CurrencyContext);
}
