import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  type ReactNode,
} from 'react';
import {
  DISPLAY_CURRENCIES,
  FALLBACK_EXCHANGE_RATES,
  formatLocalCurrency,
  formatPrice as formatKesPrice,
  formatCurrencyEstimate,
  detectRegionalPaymentPreference,
} from '../utils/currency';
import { getPaymentConfig, type PaymentPublicConfig } from '../services/api/paymentsApi';

const MANUAL_CURRENCY_KEY = 'midusa_currency_override_v1';
const GEO_SESSION_KEY = 'midusa_geo_session_v1';
const GEO_SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour per browser session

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

const VALID_CODES = new Set(DISPLAY_CURRENCIES.map((c) => c.code));

/**
 * Search & Shopping crawlers (Googlebot, Storebot-Google, AdsBot-Google, etc.)
 * crawl from US IPs and US timezones. Always lock their display currency to KES
 * so rendered page prices match our KES Product JSON-LD & Merchant Center feed.
 */
function isSearchOrShoppingCrawler(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /googlebot|storebot-google|adsbot-google|google-inspectiontool|googleother|mediapartners-google|bingbot|applebot|duckduckbot|yandexbot/i.test(
    ua
  );
}

function sanitizeCurrencyCode(code?: string | null): string {
  const upper = String(code || '').trim().toUpperCase();
  return VALID_CODES.has(upper) ? upper : 'KES';
}

function readCachedGeo(): GeoDetectionState | null {
  try {
    const raw = sessionStorage.getItem(GEO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.timestamp && Date.now() - parsed.timestamp < GEO_SESSION_TTL_MS && parsed?.geo) {
      return parsed.geo as GeoDetectionState;
    }
  } catch {
    // Ignore storage issues
  }
  return null;
}

function writeCachedGeo(geo: GeoDetectionState) {
  try {
    sessionStorage.setItem(GEO_SESSION_KEY, JSON.stringify({ geo, timestamp: Date.now() }));
  } catch {
    // Ignore storage issues
  }
}

function readManualOverride(): string | null {
  try {
    const val = localStorage.getItem(MANUAL_CURRENCY_KEY);
    if (val && VALID_CODES.has(val.toUpperCase())) {
      return val.toUpperCase();
    }
  } catch {
    // Ignore storage issues
  }
  return null;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: 'KES',
  detectedCurrency: 'KES',
  countryCode: 'KE',
  countryName: 'Kenya',
  city: '',
  isKenya: true,
  geoDetected: false,
  geoSource: 'default',
  isManualOverride: false,
  rates: FALLBACK_EXCHANGE_RATES,
  paymentConfig: null,
  setCurrency: () => {},
  resetToAutoGeo: () => {},
  formatPrice: formatKesPrice,
  formatKes: formatKesPrice,
  formatEstimate: (amt, code) => formatCurrencyEstimate(amt, code || 'KES', FALLBACK_EXCHANGE_RATES),
});

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [manualOverride, setManualOverride] = useState<string | null>(() => readManualOverride());
  const [geo, setGeo] = useState<GeoDetectionState>(() => {
    if (isSearchOrShoppingCrawler()) {
      return {
        countryCode: 'KE',
        countryName: 'Kenya',
        city: 'Nairobi',
        detectedCurrency: 'KES',
        isKenya: true,
        detected: true,
        source: 'default',
      };
    }
    const cached = readCachedGeo();
    if (cached) return cached;
    const tzFallback = detectRegionalPaymentPreference();
    return {
      countryCode: tzFallback.countryCode,
      countryName: tzFallback.countryName,
      city: '',
      detectedCurrency: tzFallback.suggestedCurrency,
      isKenya: tzFallback.isLikelyKenya,
      detected: false,
      source: 'timezone',
    };
  });
  const [rates, setRates] = useState<Record<string, number>>(FALLBACK_EXCHANGE_RATES);
  const [paymentConfig, setPaymentConfig] = useState<PaymentPublicConfig | null>(null);

  useEffect(() => {
    // Keep Google / Shopping crawlers locked to KES so page prices always match Merchant Center feed
    if (isSearchOrShoppingCrawler()) return;
    let active = true;

    async function resolveGeolocationAndRates() {
      // Run Vercel Edge /api/geo and Backend /api/payments/config (FX rates + IP fallback) in parallel
      const edgeGeoPromise = fetch('/api/geo', { cache: 'no-store' })
        .then(async (res) => {
          if (!res.ok) return null;
          const ct = res.headers.get('content-type') || '';
          if (!ct.includes('application/json')) return null;
          return res.json();
        })
        .catch(() => null);

      const configPromise = getPaymentConfig().catch(() => null);

      const [edgeGeo, cfg] = await Promise.all([edgeGeoPromise, configPromise]);
      if (!active) return;

      if (cfg) {
        setPaymentConfig(cfg);
        if (cfg.exchangeRates && Object.keys(cfg.exchangeRates).length > 0) {
          setRates({ ...FALLBACK_EXCHANGE_RATES, ...cfg.exchangeRates });
        }
      }

      // Priority 1: Explicit Vercel Edge IP Geolocation (native x-vercel-ip-country)
      if (edgeGeo?.detected && edgeGeo.countryCode) {
        const nextGeo: GeoDetectionState = {
          countryCode: String(edgeGeo.countryCode).toUpperCase(),
          countryName: edgeGeo.countryName || edgeGeo.countryCode,
          city: edgeGeo.city || '',
          detectedCurrency: sanitizeCurrencyCode(edgeGeo.currency),
          isKenya: Boolean(edgeGeo.isKenya),
          detected: true,
          source: 'vercel-edge',
        };
        setGeo(nextGeo);
        writeCachedGeo(nextGeo);
        return;
      }

      // Priority 2: Backend IP Geolocation (from /api/payments/config visitorGeo via ipwho.is)
      const backendGeo = (cfg as any)?.visitorGeo;
      if (backendGeo?.detected && backendGeo.countryCode) {
        const nextGeo: GeoDetectionState = {
          countryCode: String(backendGeo.countryCode).toUpperCase(),
          countryName: backendGeo.countryName || backendGeo.countryCode,
          city: backendGeo.city || '',
          detectedCurrency: sanitizeCurrencyCode(backendGeo.currency),
          isKenya: Boolean(backendGeo.isKenya),
          detected: true,
          source: 'backend-ip',
        };
        setGeo(nextGeo);
        writeCachedGeo(nextGeo);
        return;
      }

      // Priority 3: Graceful browser timezone fallback (offline / localhost)
      const tz = detectRegionalPaymentPreference();
      const tzGeo: GeoDetectionState = {
        countryCode: tz.countryCode,
        countryName: tz.countryName,
        city: '',
        detectedCurrency: sanitizeCurrencyCode(tz.suggestedCurrency),
        isKenya: tz.isLikelyKenya,
        detected: false,
        source: 'timezone',
      };
      setGeo(tzGeo);
    }

    resolveGeolocationAndRates();
    return () => {
      active = false;
    };
  }, []);

  const setCurrency = useCallback((code: string) => {
    const clean = sanitizeCurrencyCode(code);
    setManualOverride(clean);
    try {
      localStorage.setItem(MANUAL_CURRENCY_KEY, clean);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const resetToAutoGeo = useCallback(() => {
    setManualOverride(null);
    try {
      localStorage.removeItem(MANUAL_CURRENCY_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const activeCurrency = manualOverride || geo.detectedCurrency || 'KES';

  const formatPrice = useCallback(
    (amountKes: number | string | null | undefined) =>
      formatLocalCurrency(amountKes, activeCurrency, rates),
    [activeCurrency, rates]
  );

  const formatEstimate = useCallback(
    (amountKes: number, overrideCode?: string) =>
      formatCurrencyEstimate(amountKes, overrideCode || activeCurrency, rates),
    [activeCurrency, rates]
  );

  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency: activeCurrency,
      detectedCurrency: geo.detectedCurrency,
      countryCode: geo.countryCode,
      countryName: geo.countryName,
      city: geo.city,
      isKenya: geo.isKenya,
      geoDetected: geo.detected,
      geoSource: geo.source,
      isManualOverride: Boolean(manualOverride),
      rates,
      paymentConfig,
      setCurrency,
      resetToAutoGeo,
      formatPrice,
      formatKes: formatKesPrice,
      formatEstimate,
    }),
    [
      activeCurrency,
      geo,
      manualOverride,
      rates,
      paymentConfig,
      setCurrency,
      resetToAutoGeo,
      formatPrice,
      formatEstimate,
    ]
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCurrency() {
  return useContext(CurrencyContext);
}
