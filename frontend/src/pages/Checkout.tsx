import { useState, useEffect, useRef, type FormEvent, type ChangeEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Lock,
  ShoppingCart,
  Smartphone,
  ShieldCheck,
  RefreshCw,
  XCircle,
  Download,
  BookOpen,
  Check,
  AlertCircle,
  Mail,
  ChevronDown,
  ChevronUp,
  Copy,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useFlashSale } from '../context/FlashSaleContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCurrency } from '../context/CurrencyContext';
import {
  createOrder,
  quoteOrder,
  verifyPaystackPayment,
  getPaymentStatus,
  validateMpesaReceipt,
  claimGuestOrder,
} from '../services/api';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../utils/imageUrl';
import SEO from '../components/seo/SEO';
import Button from '../components/ui/Button';
import type { CartItem, FlashPricing } from '../types';

type PaymentMethodTab = 'mpesa' | 'paystack';

const GUEST_ORDER_STORAGE_KEY = 'midusa_guest_order';

interface PurchasedBookItem {
  id: string;
  title: string;
  pdfUrl?: string | null;
  coverImage?: string | null;
}

function validateKenyanPhone(input: string): { valid: boolean; clean?: string; error?: string } {
  let digits = input.trim().replace(/\D/g, '');
  if (!digits) return { valid: false, error: 'Phone number is required' };

  // Handle international prefix 00254...
  if (digits.startsWith('00254')) {
    digits = digits.slice(2);
  }
  // Handle +25407... or +25401... (common when users keep the leading 0 after +254)
  if (/^2540[17]\d{8}$/.test(digits)) {
    digits = '254' + digits.slice(4);
  }

  if (/^254[17]\d{8}$/.test(digits)) {
    return { valid: true, clean: digits };
  }
  if (/^0[17]\d{8}$/.test(digits)) {
    return { valid: true, clean: '254' + digits.slice(1) };
  }
  if (/^[17]\d{8}$/.test(digits)) {
    return { valid: true, clean: '254' + digits };
  }

  return {
    valid: false,
    error: 'Enter a valid Kenyan number (e.g. 07XX, 01XX, 7XX, 1XX, or +254...)',
  };
}

function isValidEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());
}

function extractConfirmedBooks(payment: Record<string, any> | null): PurchasedBookItem[] {
  return (payment?.orders?.items || [])
    .map((it: Record<string, any>) => ({
      id: it.book_id || it.books?.id,
      title: it.books?.title || 'eBook',
      pdfUrl: it.books?.pdf_url || null,
      coverImage: it.books?.cover_url || null,
    }))
    .filter((b: PurchasedBookItem) => Boolean(b.pdfUrl));
}

/* ── Recognizable Payment Brand Badges (App-Style) ── */
function MpesaBrandBadge() {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#16a34a]/10 border border-[#16a34a]/25 text-[#16a34a] text-[10px] font-extrabold tracking-tight">
      M-PESA
    </span>
  );
}

function CardBrandBadges() {
  return (
    <div className="inline-flex items-center gap-1.5 flex-shrink-0">
      {/* VISA */}
      <span className="inline-flex items-center justify-center h-5 px-1.5 rounded bg-white border border-[#dadce0] text-[9px] font-black italic tracking-tight text-[#1a1f71]">
        VISA
      </span>
      {/* Mastercard overlapping circles */}
      <span
        className="inline-flex items-center justify-center h-5 px-1.5 rounded bg-white border border-[#dadce0]"
        aria-label="Mastercard"
      >
        <span className="w-2.5 h-2.5 rounded-full bg-[#EB001B]" />
        <span className="w-2.5 h-2.5 rounded-full bg-[#F79E1B] -ml-1 opacity-90" />
      </span>
    </div>
  );
}

function RadioDot({ selected, accent = 'blue' }: { selected: boolean; accent?: 'green' | 'blue' }) {
  const ringColor = accent === 'green' ? 'border-[#16a34a]' : 'border-[#1E90FF]';
  const fillColor = accent === 'green' ? 'bg-[#16a34a]' : 'bg-[#1E90FF]';
  return (
    <span
      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
        selected ? ringColor : 'border-[#cbd5e1]'
      }`}
    >
      {selected && <span className={`w-2.5 h-2.5 rounded-full ${fillColor}`} />}
    </span>
  );
}

function PageWrap({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[82vh] bg-white flex items-center justify-center p-4 py-10 sm:py-12">
      {children}
    </div>
  );
}

export default function Checkout() {
  const { cart, clearCart, syncCartPrices } = useCart();
  const { getDiscountedPrice } = useFlashSale();
  const { user, openAuthModal } = useAuth();
  const { success, error } = useToast();
  const {
    currency,
    countryCode,
    countryName,
    city,
    isKenya,
    rates,
    paymentConfig,
    formatPrice,
    formatKes,
    formatEstimate,
  } = useCurrency();
  const [searchParams, setSearchParams] = useSearchParams();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodTab>('mpesa');
  const userToggledMethodRef = useRef(false);
  const [paystackChargeCurrency, setPaystackChargeCurrency] = useState<'KES' | 'USD'>('KES');
  const userToggledChargeCurrencyRef = useRef(false);
  const [buyerEmail, setBuyerEmail] = useState<string>(user?.email || '');
  const [emailError, setEmailError] = useState('');
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const [syncedQuoteTotal, setSyncedQuoteTotal] = useState<number | null>(null);
  const [isQuoteLoading, setIsQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  const [isProcessing, setIsProcessing] = useState(false);
  const [isVerifyingPaystack, setIsVerifyingPaystack] = useState(false);
  const [orderComplete, setOrderComplete] = useState(false);
  const [paymentFailed, setPaymentFailed] = useState(false);
  const [failureReason, setFailureReason] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [phoneError, setPhoneError] = useState('');

  const [purchasedBooks, setPurchasedBooks] = useState<PurchasedBookItem[]>([]);
  const [confirmedReceipt, setConfirmedReceipt] = useState<string | null>(null);
  const [confirmedMethod, setConfirmedMethod] = useState<PaymentMethodTab>('mpesa');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [guestClaimInfo, setGuestClaimInfo] = useState<{
    orderId: string;
    token: string;
    paymentId?: string;
  } | null>(null);
  const [guestClaimSaved, setGuestClaimSaved] = useState(false);
  const [isClaimingGuest, setIsClaimingGuest] = useState(false);
  const [receiptInput, setReceiptInput] = useState('');
  const [isVerifyingReceipt, setIsVerifyingReceipt] = useState(false);

  const [pendingPaymentId, setPendingPaymentId] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollInFlightRef = useRef(false);
  const pollStartMsRef = useRef<number>(0);
  const verifiedRefOnce = useRef<string | null>(null);

  // Restore recent completed guest order (e.g. after page refresh or Google OAuth redirect to claim)
  useEffect(() => {
    let active = true;
    try {
      const raw = sessionStorage.getItem(GUEST_ORDER_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved?.ts && Date.now() - Number(saved.ts) > 24 * 60 * 60 * 1000) {
        sessionStorage.removeItem(GUEST_ORDER_STORAGE_KEY);
        return;
      }
      if (saved?.orderId && saved?.token) {
        setGuestClaimInfo({
          orderId: saved.orderId,
          token: saved.token,
          paymentId: saved.paymentId,
        });
        setActiveOrderId(saved.orderId);
        if (saved.paymentId) {
          getPaymentStatus(saved.paymentId, user?.token, saved.token)
            .then((payment) => {
              if (!active || !payment) return;
              if (payment.status === 'completed') {
                setConfirmedReceipt(payment.mpesa_receipt_number || payment.mpesaReceipt || null);
                setConfirmedMethod(payment.payment_method === 'paystack' ? 'paystack' : 'mpesa');
                setPurchasedBooks(extractConfirmedBooks(payment));
                setOrderComplete(true);
              }
            })
            .catch(() => {});
        }
      }
    } catch {
      // ignore storage errors
    }
    return () => {
      active = false;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (user?.email && !buyerEmail) {
      setBuyerEmail(user.email);
    }
  }, [user?.email, buyerEmail]);

  useEffect(() => {
    if (userToggledMethodRef.current) return;
    if (!isKenya && paymentConfig?.paystack?.enabled) {
      setPaymentMethod('paystack');
    } else if (isKenya) {
      setPaymentMethod('mpesa');
    }
  }, [isKenya, paymentConfig?.paystack?.enabled]);

  // Verify Paystack redirect return (?reference=... or ?trxref=...)
  const paystackReturnRef = searchParams.get('reference') || searchParams.get('trxref') || '';
  useEffect(() => {
    if (!paystackReturnRef || verifiedRefOnce.current === paystackReturnRef) return;
    verifiedRefOnce.current = paystackReturnRef;

    let active = true;
    setPaymentMethod('paystack');
    setIsVerifyingPaystack(true);
    setPaymentFailed(false);
    setFailureReason('');

    let storedGuestToken: string | null = guestClaimInfo?.token || null;
    if (!storedGuestToken) {
      try {
        const raw = sessionStorage.getItem(GUEST_ORDER_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.token) storedGuestToken = String(parsed.token);
        }
      } catch {
        // ignore storage errors
      }
    }

    const verifyWithRetry = async (attempt = 1): Promise<void> => {
      try {
        const payment = await verifyPaystackPayment(
          paystackReturnRef,
          user?.token,
          storedGuestToken
        );
        if (!active) return;

        if (payment?.status === 'completed') {
          setConfirmedReceipt(payment.mpesa_receipt_number || paystackReturnRef);
          setConfirmedMethod('paystack');
          setPurchasedBooks(extractConfirmedBooks(payment));
          setOrderComplete(true);
          clearCart();
          success('Payment confirmed');
          setSearchParams({}, { replace: true });
          setIsVerifyingPaystack(false);
          return;
        }

        if (payment?.status === 'pending' && attempt < 4) {
          setTimeout(() => {
            if (active) verifyWithRetry(attempt + 1);
          }, 2500);
          return;
        }

        setPaymentFailed(true);
        setFailureReason(
          payment?.result_desc || 'Your card payment was cancelled or could not be confirmed.'
        );
        error('Payment not completed');
        setSearchParams({}, { replace: true });
        setIsVerifyingPaystack(false);
      } catch (err: unknown) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to verify Paystack payment.';
        setPaymentFailed(true);
        setFailureReason(msg);
        error('Verification failed');
        setSearchParams({}, { replace: true });
        setIsVerifyingPaystack(false);
      }
    };

    verifyWithRetry(1);
    return () => {
      active = false;
    };
  }, [paystackReturnRef, user?.token, clearCart, success, error, setSearchParams]);

  const cartItems = cart as CartItem[];
  const resolveFlash = getDiscountedPrice as ((b: CartItem) => FlashPricing | null) | undefined;

  function getEffectivePrice(item: CartItem): number {
    if (item.isBundle) return item.price || 0;
    const flash = resolveFlash ? resolveFlash(item) : null;
    return flash ? flash.salePrice : item.effectivePrice || item.price || 0;
  }

  const computedLiveTotal = cartItems.reduce(
    (sum, item) => sum + getEffectivePrice(item) * (item.quantity || 1),
    0
  );
  const liveTotal = syncedQuoteTotal !== null ? syncedQuoteTotal : computedLiveTotal;
  const paystackEnabled = Boolean(paymentConfig?.paystack?.enabled);
  const paystackMode = paymentConfig?.paystack?.mode || 'unconfigured';
  const paystackUsdEnabled = Boolean(paymentConfig?.paystack?.usdEnabled);
  const paystackUsdMinAmount = Number(paymentConfig?.paystack?.usdMinAmount) || 1;
  const usdRate = Number(rates?.USD) || 0.00775;
  const liveTotalUsd = Number((liveTotal * usdRate).toFixed(2));
  const canPayInUsd = paystackUsdEnabled && liveTotalUsd >= paystackUsdMinAmount;
  const effectivePaystackCurrency: 'KES' | 'USD' =
    canPayInUsd && paystackChargeCurrency === 'USD' ? 'USD' : 'KES';
  const isPaystackAvailable = paymentConfig ? paystackEnabled : true;

  useEffect(() => {
    if (userToggledChargeCurrencyRef.current) return;
    if (!isKenya && canPayInUsd) {
      setPaystackChargeCurrency('USD');
    } else {
      setPaystackChargeCurrency('KES');
    }
  }, [isKenya, canPayInUsd]);

  const checkoutCartKey = cartItems
    .map((i) => `${i.isBundle ? 'B' : 'K'}:${i.bundleId || i.id}:${i.quantity || 1}`)
    .join(',');

  useEffect(() => {
    if (!checkoutCartKey) {
      setSyncedQuoteTotal(null);
      setIsQuoteLoading(false);
      setQuoteError('');
      return;
    }
    let active = true;
    setIsQuoteLoading(true);
    setQuoteError('');
    const items = checkoutCartKey
      .split(',')
      .filter(Boolean)
      .map((entry) => {
        const [kind, id, qty] = entry.split(':');
        return kind === 'B'
          ? { bundleId: id, isBundle: true, quantity: Number(qty) || 1 }
          : { bookId: id, quantity: Number(qty) || 1 };
      });

    quoteOrder(items, user?.token, currency)
      .then((q) => {
        if (!active) return;
        if (q?.items) syncCartPrices(q.items);
        if (typeof q?.totalAmount === 'number' && Number.isFinite(q.totalAmount) && q.totalAmount > 0) {
          setSyncedQuoteTotal(q.totalAmount);
        } else {
          setQuoteError('Unable to verify live prices from server.');
        }
      })
      .catch((err) => {
        if (active) setQuoteError(err?.message || 'Unable to verify live prices from server.');
      })
      .finally(() => {
        if (active) setIsQuoteLoading(false);
      });

    return () => {
      active = false;
    };
  }, [checkoutCartKey, user?.token, currency, syncCartPrices]);

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, []);

  // Automatically save guest purchase to permanent library if user signs in right after paying
  useEffect(() => {
    if (!orderComplete || !user?.token || !guestClaimInfo || guestClaimSaved || isClaimingGuest) {
      return;
    }
    let active = true;
    setIsClaimingGuest(true);
    claimGuestOrder(guestClaimInfo.orderId, guestClaimInfo.token, user.token)
      .then(() => {
        if (!active) return;
        setGuestClaimSaved(true);
        setGuestClaimInfo(null);
        try {
          sessionStorage.removeItem(GUEST_ORDER_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        success('Saved to your permanent library!');
      })
      .catch((claimErr: unknown) => {
        console.warn('Guest order claim notice:', claimErr);
      })
      .finally(() => {
        if (active) setIsClaimingGuest(false);
      });
    return () => {
      active = false;
    };
  }, [orderComplete, user?.token, guestClaimInfo, guestClaimSaved, isClaimingGuest, success]);

  const startPolling = (paymentId: string, guestToken?: string | null) => {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    setIsPolling(true);
    setElapsedSeconds(0);
    pollInFlightRef.current = false;
    pollStartMsRef.current = Date.now();

    pollIntervalRef.current = setInterval(async () => {
      const elapsed = Math.floor((Date.now() - pollStartMsRef.current) / 1000);
      setElapsedSeconds(elapsed);

      if (elapsed >= 75) {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setIsPolling(false);
        setPaymentFailed(true);
        setFailureReason('Payment confirmation timed out. If you entered your M-Pesa PIN, paste your M-Pesa SMS code below to unlock immediately.');
        return;
      }

      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        const payment = await getPaymentStatus(paymentId, user?.token, guestToken);
        if (!payment) return;
        if (payment.status === 'completed') {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsPolling(false);
          setConfirmedReceipt(payment.mpesa_receipt_number || payment.mpesaReceipt || null);
          setConfirmedMethod('mpesa');
          setPurchasedBooks(extractConfirmedBooks(payment));
          setOrderComplete(true);
          clearCart();
          success(
            user?.token
              ? 'Payment confirmed — your PDF is saved in My Library!'
              : 'Payment confirmed — your PDF is ready to download!'
          );
        } else if (payment.status === 'failed') {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsPolling(false);
          setPaymentFailed(true);
          setFailureReason(payment.result_desc || 'Payment was cancelled or timed out.');
          error('Payment not completed');
        }
      } catch (pollErr: unknown) {
        const msg = pollErr instanceof Error ? pollErr.message : String(pollErr);
        console.warn('Status check notice:', msg);
      } finally {
        pollInFlightRef.current = false;
      }
    }, 2000);
  };

  const handleManualReceiptVerify = async () => {
    const code = receiptInput.trim().toUpperCase();
    if (!code || !activeOrderId) {
      error('Enter your M-Pesa confirmation code (e.g., QA12BC34DE)');
      return;
    }
    setIsVerifyingReceipt(true);
    try {
      const res = await validateMpesaReceipt(
        {
          orderId: activeOrderId,
          receiptCode: code,
          phoneNumber: phoneValidation.clean || phoneNumber,
        },
        user?.token
      );
      if (res?.validated || res?.status === 'completed') {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setIsPolling(false);
        setPaymentFailed(false);
        setConfirmedReceipt(res.receiptNumber || code);
        setConfirmedMethod('mpesa');
        if (pendingPaymentId) {
          const freshPayment = await getPaymentStatus(
            pendingPaymentId,
            user?.token,
            guestClaimInfo?.token
          ).catch(() => null);
          if (freshPayment) {
            setPurchasedBooks(extractConfirmedBooks(freshPayment));
          }
        }
        setOrderComplete(true);
        clearCart();
        success('Payment verified — your eBooks are unlocked!');
      }
    } catch (verifyErr: unknown) {
      const msg = verifyErr instanceof Error ? verifyErr.message : 'Unable to verify M-Pesa code';
      error(msg);
    } finally {
      setIsVerifyingReceipt(false);
    }
  };

  const handlePhoneChange = (e: ChangeEvent<HTMLInputElement>) => {
    setPhoneNumber(e.target.value);
    if (phoneError) setPhoneError('');
  };

  const handleEmailChange = (e: ChangeEvent<HTMLInputElement>) => {
    setBuyerEmail(e.target.value);
    if (emailError) setEmailError('');
  };

  const phoneValidation = validateKenyanPhone(phoneNumber);
  const isPhoneValid = phoneNumber.trim().length >= 9 && phoneValidation.valid;

  const submitCheckout = async (overridePhone?: string) => {
    const orderItemsPayload = cartItems.map((item) =>
      item.isBundle
        ? { bundleId: item.bundleId || item.id, isBundle: true, quantity: item.quantity || 1 }
        : { bookId: item.id, quantity: item.quantity || 1 }
    );

    if (paymentMethod === 'paystack') {
      if (paymentConfig && !paystackEnabled) {
        error('Card & Paystack payments are temporarily unavailable. Please use M-Pesa for now.');
        return;
      }
      const cleanEmail = buyerEmail.trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) {
        setEmailError('Enter a valid email address for your receipt');
        return;
      }

      setIsProcessing(true);
      setPaymentFailed(false);
      setFailureReason('');
      try {
        const callbackUrl = `${window.location.origin}/checkout`;
        const orderResult = await createOrder(
          {
            items: orderItemsPayload,
            email: cleanEmail,
            paymentMethod: 'paystack',
            expectedTotal: syncedQuoteTotal,
            callbackUrl,
            displayCurrency: currency,
            chargeCurrency: effectivePaystackCurrency,
            geo: { city, countryCode, countryName },
          },
          user?.token
        );

        if (orderResult?.amount !== undefined) {
          setSyncedQuoteTotal(Number(orderResult.amount));
        }

        const guestToken = orderResult?.guestOrderToken || null;
        const paymentId = orderResult?.payment?.paymentId;
        if (guestToken && orderResult?.id) {
          setGuestClaimInfo({ orderId: orderResult.id, token: guestToken, paymentId });
          try {
            sessionStorage.setItem(
              GUEST_ORDER_STORAGE_KEY,
              JSON.stringify({ orderId: orderResult.id, token: guestToken, paymentId, ts: Date.now() })
            );
          } catch {
            // ignore storage errors
          }
        }

        const authorizationUrl = orderResult?.payment?.authorizationUrl;
        if (!authorizationUrl) {
          throw new Error('Unable to launch Paystack checkout. Please try again.');
        }

        window.location.assign(authorizationUrl);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to start international checkout';
        error(msg);
        setIsProcessing(false);
      }
      return;
    }

    const effectivePhone = typeof overridePhone === 'string' ? overridePhone : phoneNumber;
    const val = validateKenyanPhone(effectivePhone);
    if (!val.valid) {
      setPhoneError(val.error || 'Invalid phone number');
      return;
    }

    setIsProcessing(true);
    setPaymentFailed(false);
    setFailureReason('');
    try {
      const orderResult = await createOrder(
        {
          items: orderItemsPayload,
          phoneNumber: val.clean,
          paymentMethod: 'mpesa',
          expectedTotal: syncedQuoteTotal,
          geo: { city, countryCode, countryName },
        },
        user?.token
      );
      if (orderResult?.amount !== undefined) {
        setSyncedQuoteTotal(Number(orderResult.amount));
      }
      if (orderResult?.id) {
        setActiveOrderId(orderResult.id);
      }
      const paymentId = orderResult.payment?.paymentId;
      const guestToken = orderResult?.guestOrderToken || null;
      if (guestToken && orderResult?.id) {
        setGuestClaimInfo({ orderId: orderResult.id, token: guestToken, paymentId });
        try {
          sessionStorage.setItem(
            GUEST_ORDER_STORAGE_KEY,
            JSON.stringify({ orderId: orderResult.id, token: guestToken, paymentId, ts: Date.now() })
          );
        } catch {
          // ignore storage errors
        }
      } else {
        setGuestClaimInfo(null);
        try {
          sessionStorage.removeItem(GUEST_ORDER_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
      }
      if (paymentId) {
        setPendingPaymentId(paymentId);
        startPolling(paymentId, guestToken);
      } else {
        throw new Error(
          orderResult.payment?.customerMessage ||
            'Unable to send M-Pesa prompt. Please check your phone number.'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to send M-Pesa prompt';
      error(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitCheckout();
  };

  const handleRetry = () => {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    pollInFlightRef.current = false;
    setPaymentFailed(false);
    setFailureReason('');
    setPendingPaymentId(null);
    setIsPolling(false);
    setIsVerifyingPaystack(false);
    setElapsedSeconds(0);
    setPurchasedBooks([]);
    setOrderComplete(false);
  };

  const handleCopyReceipt = () => {
    if (!confirmedReceipt) return;
    navigator.clipboard?.writeText(confirmedReceipt);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  // ── Verifying Paystack Return ──────────────────────────────────────────────
  if (isVerifyingPaystack) {
    return (
      <PageWrap>
        <SEO title="Verifying Payment | MidusaElibrary" noindex={true} />
        <div className="max-w-sm w-full bg-white border border-[#dadce0] rounded-2xl p-8 text-center">
          <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center bg-[#E8F3FF] text-[#1E90FF]">
            <RefreshCw className="w-6 h-6 animate-spin" />
          </div>
          <h1 className="text-lg font-semibold text-[#202124] mb-1.5 font-display">
            Confirming payment
          </h1>
          <p className="text-xs sm:text-sm text-[#64748b] leading-relaxed">
            Verifying your card transaction and unlocking your downloads…
          </p>
        </div>
      </PageWrap>
    );
  }

  // ── Empty Cart ─────────────────────────────────────────────────────────────
  if (cartItems.length === 0 && !orderComplete && !pendingPaymentId && !paymentFailed) {
    return (
      <PageWrap>
        <SEO title="Your Cart is Empty | MidusaElibrary" noindex={true} />
        <div className="max-w-sm w-full text-center bg-white border border-[#dadce0] rounded-2xl p-8">
          <div className="w-12 h-12 rounded-full mx-auto mb-4 flex items-center justify-center bg-[#E8F3FF] text-[#1E90FF]">
            <ShoppingCart className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-semibold text-[#202124] mb-1.5 font-display">
            Your cart is empty
          </h1>
          <p className="text-xs sm:text-sm text-[#64748b] mb-6">
            Add eBooks to your cart before checking out.
          </p>
          <Link to="/library">
            <Button className="w-full">Browse library</Button>
          </Link>
        </div>
      </PageWrap>
    );
  }

  // ── Payment Confirmed (Receipt Sheet) ──────────────────────────────────────
  if (orderComplete) {
    return (
      <PageWrap>
        <SEO title="Payment Confirmed | MidusaElibrary" noindex={true} />
        <div className="max-w-md w-full bg-white border border-[#dadce0] rounded-2xl p-6 sm:p-8 text-center">
          <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center bg-[#16a34a]/10 text-[#16a34a]">
            <Check className="w-7 h-7 stroke-[2.5]" />
          </div>

          <h1 className="text-2xl font-semibold text-[#202124] mb-1 font-display">
            Payment successful
          </h1>
          <p className="text-xs sm:text-sm text-[#64748b] mb-6">
            {user || guestClaimSaved
              ? 'Your eBooks are unlocked and saved permanently in My Library.'
              : 'Your eBooks are unlocked — tap below to download your PDF right now.'}
          </p>

          {confirmedReceipt && (
            <div className="mb-6 px-4 py-3 rounded-xl bg-[#f8f9fa] border border-[#e8eaed] flex items-center justify-between text-left gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold text-[#64748b] uppercase tracking-wider">
                  {confirmedMethod === 'paystack' ? 'Paystack reference' : 'M-Pesa receipt'}
                </p>
                <p className="font-mono text-xs sm:text-sm font-semibold text-[#202124] mt-0.5 truncate">
                  {confirmedReceipt}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyReceipt}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E90FF] hover:bg-[#E8F3FF] px-2.5 py-1.5 rounded-lg transition-colors flex-shrink-0 cursor-pointer"
              >
                {copiedRef ? <Check className="w-3.5 h-3.5 text-[#16a34a]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedRef ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}

          <div className="space-y-2.5 mb-6">
            {purchasedBooks.length > 0 ? (
              purchasedBooks.map((book, i) => (
                <a
                  key={book.id || i}
                  href={book.pdfUrl || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className={`w-full py-3 px-4 rounded-xl text-xs sm:text-sm flex items-center gap-3 bg-[#16a34a] hover:bg-[#15803d] text-white font-medium transition-colors cursor-pointer ${
                    !book.pdfUrl ? 'pointer-events-none opacity-60' : ''
                  }`}
                >
                  {book.coverImage && (
                    <img
                      src={resolveCoverUrl(book.coverImage, 240)}
                      alt={`${book.title} cover`}
                      width={28}
                      height={36}
                      className="w-7 h-9 object-cover rounded flex-shrink-0"
                    />
                  )}
                  <span className="flex-1 text-left truncate">{book.title}</span>
                  <Download className="w-4 h-4 flex-shrink-0" />
                </a>
              ))
            ) : (
              <Link to="/dashboard">
                <Button className="w-full py-3 gap-2">
                  <BookOpen className="w-4 h-4" />
                  <span>Open my library</span>
                </Button>
              </Link>
            )}
          </div>

          {/* Optional Post-Purchase Account Save for Guest Buyers */}
          {!user && guestClaimInfo && (
            <div className="mb-5 p-4 rounded-xl bg-[#E8F3FF]/65 border border-[#1E90FF]/25 text-left">
              <p className="text-xs font-semibold text-[#202124]">
                Want to keep these books saved forever?
              </p>
              <p className="text-[11px] text-[#5f6368] mt-0.5 mb-3">
                Sign in with Google to save your purchase permanently in My Library so you can re-download anytime.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal({ redirectPath: '/checkout', reason: 'checkout' })}
                className="w-full py-2.5 px-4 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Save to My Library (Sign in with Google)
              </button>
            </div>
          )}

          {guestClaimSaved && (
            <div className="mb-5 px-4 py-2.5 rounded-xl bg-[#16a34a]/10 border border-[#16a34a]/25 text-[#16a34a] text-xs font-semibold flex items-center justify-center gap-1.5">
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>Saved to your permanent library!</span>
            </div>
          )}

          <div className="pt-4 border-t border-[#e8eaed] flex items-center justify-center gap-5 text-xs">
            {(user || guestClaimSaved) && (
              <Link to="/dashboard?tab=library" className="font-medium text-[#1E90FF] hover:underline">
                My Library
              </Link>
            )}
            <Link to="/library" className="text-[#64748b] hover:text-[#202124]">
              Keep browsing
            </Link>
          </div>
        </div>
      </PageWrap>
    );
  }

  // ── Payment Failed ─────────────────────────────────────────────────────────
  if (paymentFailed) {
    return (
      <PageWrap>
        <SEO title="Payment Not Completed | MidusaElibrary" noindex={true} />
        <div className="max-w-sm w-full bg-white border border-[#dc2626]/30 rounded-2xl p-6 sm:p-8 text-center">
          <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center bg-[#dc2626]/10 text-[#dc2626]">
            <XCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-semibold text-[#202124] mb-1.5 font-display">
            Payment not completed
          </h1>
          <p className="text-xs sm:text-sm text-[#64748b] mb-5 leading-relaxed">
            {failureReason || 'The payment was cancelled or timed out. No funds were charged.'}
          </p>

          {activeOrderId && (
            <div className="mb-5 p-3.5 rounded-xl bg-[#f8f9fa] border border-[#e8eaed] text-left">
              <p className="text-[11px] font-semibold text-[#202124] mb-1.5">
                Already paid? Enter your M-Pesa SMS code:
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={receiptInput}
                  onChange={(e) => setReceiptInput(e.target.value.toUpperCase())}
                  placeholder="e.g. QA12BC34DE"
                  className="flex-1 px-3 py-2 text-xs font-mono uppercase bg-white border border-[#dadce0] rounded-lg focus:outline-none focus:border-[#1E90FF]"
                />
                <button
                  type="button"
                  disabled={isVerifyingReceipt || !receiptInput.trim()}
                  onClick={handleManualReceiptVerify}
                  className="px-3.5 py-2 rounded-lg bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {isVerifyingReceipt ? '...' : 'Unlock'}
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <Button onClick={handleRetry} className="w-full py-3">
              Try again
            </Button>
            <Link to="/cart" className="block">
              <Button variant="outline" className="w-full py-2.5">
                Back to cart
              </Button>
            </Link>
          </div>
        </div>
      </PageWrap>
    );
  }

  // ── Awaiting M-Pesa PIN (App-Style Live Sheet) ─────────────────────────────
  if (pendingPaymentId && isPolling) {
    const progressPct = Math.min((elapsedSeconds / 75) * 100, 100);

    return (
      <PageWrap>
        <SEO title="Approve M-Pesa Prompt | MidusaElibrary" noindex={true} />
        <div className="max-w-sm w-full bg-white border border-[#dadce0] rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col items-center mb-6 text-center">
            <div className="relative w-14 h-14 rounded-full flex items-center justify-center bg-[#16a34a]/10 text-[#16a34a] mb-4">
              <Smartphone className="w-7 h-7" />
              <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#16a34a] border-2 border-white animate-pulse" />
            </div>

            <h1 className="text-xl font-semibold text-[#202124] mb-1.5 font-display">
              Approve on your phone
            </h1>
            <p className="text-xs sm:text-sm text-[#64748b] leading-relaxed">
              Enter your M-Pesa PIN on{' '}
              <strong className="text-[#202124] font-mono">{phoneNumber}</strong> to pay{' '}
              <strong className="text-[#202124]">{formatPrice(liveTotal)}</strong>.
            </p>
          </div>

          <div className="mb-5">
            <div className="flex justify-between text-xs text-[#64748b] mb-2">
              <span className="flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#1E90FF]" />
                Confirming payment…
              </span>
              <span className="font-mono">{elapsedSeconds}s</span>
            </div>
            <div className="w-full bg-[#e8eaed] rounded-full overflow-hidden h-1.5">
              <div
                className="h-full bg-[#16a34a] rounded-full transition-all duration-1000"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between px-4 py-3 bg-[#f8f9fa] border border-[#e8eaed] rounded-xl mb-4">
            <span className="text-xs text-[#64748b]">Total due</span>
            <span className="text-base font-bold text-[#202124] font-display">
              {formatPrice(liveTotal)}
            </span>
          </div>

          {elapsedSeconds >= 10 && activeOrderId && (
            <div className="mb-4 p-3 rounded-xl bg-[#f8f9fa] border border-[#e8eaed]">
              <p className="text-[11px] font-semibold text-[#202124] mb-1.5">
                Already received M-Pesa SMS? Enter code to unlock faster:
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={receiptInput}
                  onChange={(e) => setReceiptInput(e.target.value.toUpperCase())}
                  placeholder="e.g. QA12BC34DE"
                  className="flex-1 px-3 py-2 text-xs font-mono uppercase bg-white border border-[#dadce0] rounded-lg focus:outline-none focus:border-[#1E90FF]"
                />
                <button
                  type="button"
                  disabled={isVerifyingReceipt || !receiptInput.trim()}
                  onClick={handleManualReceiptVerify}
                  className="px-3.5 py-2 rounded-lg bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {isVerifyingReceipt ? '...' : 'Verify'}
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleRetry}
            className="w-full text-xs text-[#64748b] hover:text-[#dc2626] transition-colors cursor-pointer py-2 text-center font-medium"
          >
            Cancel &amp; use another method
          </button>
        </div>
      </PageWrap>
    );
  }

  // ── Main App-Style Checkout (KES Only) ────────────────────────────────────
  const isSubmitDisabled =
    isProcessing ||
    isQuoteLoading ||
    syncedQuoteTotal === null ||
    Boolean(quoteError) ||
    (paymentMethod === 'paystack' && Boolean(paymentConfig) && !paystackEnabled);

  const payButtonLabel = isProcessing
    ? paymentMethod === 'paystack'
      ? 'Opening secure checkout…'
      : 'Sending M-Pesa prompt…'
    : isQuoteLoading
    ? 'Updating total…'
    : paymentMethod === 'paystack' && effectivePaystackCurrency === 'USD'
    ? `Pay $${liveTotalUsd.toFixed(2)} USD`
    : paymentMethod === 'paystack' && currency !== 'KES'
    ? `Pay ${formatPrice(liveTotal)}`
    : `Pay ${formatKes(liveTotal)}`;

  return (
    <div className="min-h-screen bg-white pb-28 lg:pb-16">
      <SEO title="Checkout | MidusaElibrary" noindex={true} />

      {/* App-Style Top Bar (Mobile Collapsible Order Summary — like Stripe/Shopify) */}
      <div className="lg:hidden border-b border-[#e8eaed] bg-[#f8f9fa]">
        <div className="max-w-2xl mx-auto px-4">
          <button
            type="button"
            onClick={() => setMobileSummaryOpen((prev) => !prev)}
            className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E90FF]">
              <ShoppingCart className="w-4 h-4" />
              <span>
                {mobileSummaryOpen ? 'Hide' : 'Show'} order summary ({cartItems.length})
              </span>
              {mobileSummaryOpen ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </span>
            <div className="text-right">
              <span className="text-sm font-bold text-[#202124] font-display">
                {formatPrice(liveTotal)}
              </span>
            </div>
          </button>

          {mobileSummaryOpen && (
            <div className="pb-4 pt-1 border-t border-[#e8eaed] space-y-2.5">
              {cartItems.map((item) => (
                <div key={item.id} className="flex items-center gap-3">
                  <img
                    src={resolveCoverUrl(item.coverImage, 240)}
                    alt={`${item.title} cover`}
                    width={36}
                    height={48}
                    className="w-9 h-12 object-cover rounded-lg bg-white border border-[#dadce0] flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-[#202124] truncate">{item.title}</p>
                    <p className="text-[11px] text-[#64748b] truncate">
                      {item.isBundle ? `Bundle · ${item.books?.length || 0} books` : item.author}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#202124] flex-shrink-0">
                    {formatPrice(getEffectivePrice(item) * (item.quantity || 1))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Content Container */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-10">
        {/* Clean Minimal Header */}
        <div className="flex items-center justify-between gap-4 mb-6 sm:mb-8">
          <div className="flex items-center gap-3">
            <Link
              to="/cart"
              aria-label="Back to cart"
              className="w-9 h-9 rounded-full border border-[#dadce0] bg-white hover:bg-[#f8f9fa] flex items-center justify-center text-[#3c4043] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#202124] tracking-tight font-display">
                Complete payment
              </h1>
              <p className="text-xs text-[#64748b]">
                Instant PDF delivery right after confirmation
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT: App-Style Expandable Payment Methods Radio Stack */}
          <form onSubmit={handleSubmit} noValidate className="lg:col-span-7 space-y-4">
            {!user?.token && (
              <div className="p-3.5 rounded-xl bg-[#f8f9fa] border border-[#e8eaed] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#202124]">
                    Express guest checkout
                  </p>
                  <p className="text-[11px] text-[#64748b] mt-0.5 leading-snug">
                    No account needed to pay &amp; download. Sign in anytime to save books in My Library.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openAuthModal({ redirectPath: '/checkout', reason: 'checkout' })}
                  className="flex-shrink-0 px-3 py-1.5 rounded-lg border border-[#dadce0] bg-white hover:bg-[#f1f3f4] text-[#202124] text-xs font-semibold transition-colors cursor-pointer"
                >
                  Sign in
                </button>
              </div>
            )}

            {paymentMethod === 'paystack' && paystackMode === 'test' && (
              <div className="flex items-center justify-end">
                <span className="text-[11px] font-semibold text-[#1E90FF] bg-[#E8F3FF] px-2 py-0.5 rounded-full">
                  Test mode
                </span>
              </div>
            )}

            {/* Unified Bordered Payment Radio List (Exact Stripe / Uber / Google Play Pattern) */}
            <div className="bg-white border border-[#dadce0] rounded-2xl overflow-hidden divide-y divide-[#e8eaed]">
              {/* ── Option 1: M-Pesa Express (Kenya) ── */}
              <div
                className={`transition-colors ${
                  paymentMethod === 'mpesa' ? 'bg-white' : 'bg-[#fafafa]/60 hover:bg-[#f8f9fa]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    userToggledMethodRef.current = true;
                    setPaymentMethod('mpesa');
                    setEmailError('');
                  }}
                  aria-expanded={paymentMethod === 'mpesa'}
                  className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <RadioDot selected={paymentMethod === 'mpesa'} accent="green" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#202124] font-display">
                        M-Pesa Express
                      </p>
                      <p className="text-xs text-[#64748b] truncate">
                        Instant STK prompt to your phone
                      </p>
                    </div>
                  </div>
                  <MpesaBrandBadge />
                </button>

                {/* Inline Expanded M-Pesa Input */}
                {paymentMethod === 'mpesa' && (
                  <div className="px-4 sm:px-5 pb-5 pt-1 pl-12 sm:pl-[52px]">
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="mpesa-phone" className="text-xs font-medium text-[#202124]">
                        Phone number
                      </label>
                      {isPhoneValid && (
                        <span className="text-[11px] font-semibold text-[#16a34a] inline-flex items-center gap-1">
                          <Check className="w-3 h-3 stroke-[2.5]" />
                          <span>Valid</span>
                        </span>
                      )}
                    </div>

                    <div
                      className={`flex items-center border rounded-xl overflow-hidden bg-white transition-all ${
                        phoneError
                          ? 'border-[#dc2626] ring-2 ring-[#dc2626]/15'
                          : isPhoneValid
                          ? 'border-[#16a34a] ring-2 ring-[#16a34a]/10'
                          : 'border-[#dadce0] focus-within:border-[#1E90FF] focus-within:ring-2 focus-within:ring-[#1E90FF]/15'
                      }`}
                    >
                      <span className="px-3.5 py-3 bg-[#f8f9fa] border-r border-[#e8eaed] text-xs font-semibold text-[#202124] select-none">
                        +254
                      </span>
                      <input
                        id="mpesa-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={phoneNumber}
                        onChange={handlePhoneChange}
                        placeholder="07XX, 01XX, 7XX, or +254..."
                        disabled={isProcessing}
                        className="flex-1 px-3.5 py-3 text-base sm:text-sm bg-white text-[#202124] placeholder-[#94a3b8] focus:outline-none"
                      />
                    </div>

                    {phoneError && (
                      <p className="mt-1.5 text-xs text-[#dc2626] flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>{phoneError}</span>
                      </p>
                    )}

                    <p className="mt-2 text-[11px] text-[#64748b]">
                      {user
                        ? 'Purchased books are unlocked instantly and saved forever in your My Library account.'
                        : 'No account needed — enter your number, approve the M-Pesa PIN prompt, and download immediately.'}
                    </p>
                  </div>
                )}
              </div>

              {/* ── Option 2: Debit / Credit Card (Paystack) ── */}
              <div
                className={`transition-colors ${
                  !isPaystackAvailable
                    ? 'bg-[#f8f9fa] opacity-80'
                    : paymentMethod === 'paystack'
                    ? 'bg-white'
                    : 'bg-[#fafafa]/60 hover:bg-[#f8f9fa]'
                }`}
              >
                <button
                  type="button"
                  disabled={!isPaystackAvailable}
                  onClick={() => {
                    if (!isPaystackAvailable) return;
                    userToggledMethodRef.current = true;
                    setPaymentMethod('paystack');
                    setPhoneError('');
                  }}
                  aria-expanded={isPaystackAvailable && paymentMethod === 'paystack'}
                  className={`w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left ${
                    isPaystackAvailable ? 'cursor-pointer' : 'cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <RadioDot
                      selected={isPaystackAvailable && paymentMethod === 'paystack'}
                      accent="blue"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-[#202124] font-display">
                          Debit / Credit Card
                        </p>
                        {!isPaystackAvailable && (
                          <span className="px-2 py-0.5 rounded-full bg-[#E8F3FF] text-[#1063B0] text-[10px] font-semibold">
                            Unavailable
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748b] truncate">
                        Visa, Mastercard &amp; Global via Paystack
                      </p>
                    </div>
                  </div>
                  <CardBrandBadges />
                </button>

                {/* Inline Expanded Paystack Input */}
                {isPaystackAvailable && paymentMethod === 'paystack' && (
                  <div className="px-4 sm:px-5 pb-5 pt-1 pl-12 sm:pl-[52px] space-y-3.5">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="paystack-email"
                          className="text-xs font-medium text-[#202124]"
                        >
                          Email for receipt
                        </label>
                        {isValidEmail(buyerEmail) && (
                          <span className="text-[11px] font-semibold text-[#16a34a] inline-flex items-center gap-1">
                            <Check className="w-3 h-3 stroke-[2.5]" />
                            <span>Ready</span>
                          </span>
                        )}
                      </div>

                      <div
                        className={`flex items-center border rounded-xl overflow-hidden bg-white transition-all ${
                          emailError
                            ? 'border-[#dc2626] ring-2 ring-[#dc2626]/15'
                            : 'border-[#dadce0] focus-within:border-[#1E90FF] focus-within:ring-2 focus-within:ring-[#1E90FF]/15'
                        }`}
                      >
                        <span className="px-3.5 py-3 bg-[#f8f9fa] border-r border-[#e8eaed] text-[#64748b]">
                          <Mail className="w-4 h-4" />
                        </span>
                        <input
                          id="paystack-email"
                          type="email"
                          autoComplete="email"
                          value={buyerEmail}
                          onChange={handleEmailChange}
                          placeholder="you@example.com"
                          disabled={isProcessing}
                          className="flex-1 px-3.5 py-3 text-base sm:text-sm bg-white text-[#202124] placeholder-[#94a3b8] focus:outline-none"
                        />
                      </div>

                      {emailError && (
                        <p className="mt-1.5 text-xs text-[#dc2626] flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                          <span>{emailError}</span>
                        </p>
                      )}
                    </div>

                    {paystackUsdEnabled && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-medium text-[#202124]">
                            Checkout currency
                          </span>
                          {!canPayInUsd && (
                            <span className="text-[11px] text-[#64748b]">
                              USD available from ${paystackUsdMinAmount.toFixed(2)}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={!canPayInUsd || isProcessing}
                            onClick={() => {
                              userToggledChargeCurrencyRef.current = true;
                              setPaystackChargeCurrency('USD');
                            }}
                            className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                              effectivePaystackCurrency === 'USD'
                                ? 'border-[#1E90FF] bg-[#E8F3FF]/60 text-[#1063B0]'
                                : 'border-[#dadce0] bg-white text-[#3c4043] hover:bg-[#f8f9fa]'
                            } ${
                              !canPayInUsd
                                ? 'opacity-50 cursor-not-allowed'
                                : 'cursor-pointer'
                            }`}
                          >
                            USD (${liveTotalUsd.toFixed(2)})
                          </button>
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => {
                              userToggledChargeCurrencyRef.current = true;
                              setPaystackChargeCurrency('KES');
                            }}
                            className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                              effectivePaystackCurrency === 'KES'
                                ? 'border-[#1E90FF] bg-[#E8F3FF]/60 text-[#1063B0]'
                                : 'border-[#dadce0] bg-white text-[#3c4043] hover:bg-[#f8f9fa]'
                            }`}
                          >
                            KES ({formatKes(liveTotal)})
                          </button>
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-[#64748b] leading-relaxed">
                      {effectivePaystackCurrency === 'USD'
                        ? `You'll be redirected to Paystack's encrypted checkout to pay $${liveTotalUsd.toFixed(2)} USD by Visa or Mastercard.`
                        : !isKenya
                        ? `You'll be redirected to Paystack's encrypted checkout to enter your Visa or Mastercard details. Charged as ${formatKes(liveTotal)}${
                            currency !== 'KES' ? ` (approx. ${formatEstimate(liveTotal)})` : ''
                          }.`
                        : "You'll be redirected to Paystack's encrypted checkout to enter your card details. Settled in KES."}
                    </p>

                    {paymentConfig && !paystackEnabled && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600" />
                        <span>
                          Add <code className="font-mono text-[11px]">PAYSTACK_SECRET_KEY</code> on the server to activate card checkout. M-Pesa is active now.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {quoteError && (
              <div className="p-3 rounded-xl bg-[#dc2626]/10 border border-[#dc2626]/25 text-xs text-[#dc2626] font-medium">
                {quoteError}
              </div>
            )}

            {/* Desktop Primary Pay Button */}
            <button
              type="submit"
              disabled={isSubmitDisabled}
              className={`hidden lg:flex w-full min-h-[50px] py-3.5 rounded-xl text-sm font-semibold items-center justify-center gap-2 text-white transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] ${
                paymentMethod === 'paystack'
                  ? 'bg-[#1E90FF] hover:bg-[#167CD9]'
                  : 'bg-[#16a34a] hover:bg-[#15803d]'
              }`}
            >
              {isProcessing || isQuoteLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>{payButtonLabel}</span>
            </button>

            {/* Minimal Trust Row */}
            <div className="flex items-center justify-center gap-5 pt-1 text-[11px] text-[#64748b]">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#16a34a]" />
                <span>256-bit SSL</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-[#1E90FF]" />
                <span>Verified checkout</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <BookOpen className="w-3.5 h-3.5 text-[#1E90FF]" />
                <span>Instant PDF</span>
              </span>
            </div>
          </form>

          {/* RIGHT (Desktop): Clean Sticky Order Summary */}
          <aside className="hidden lg:block lg:col-span-5 sticky top-24">
            <div className="bg-white border border-[#dadce0] rounded-2xl p-6">
              <div className="flex items-center justify-between pb-3.5 mb-3 border-b border-[#e8eaed]">
                <h2 className="text-sm font-semibold text-[#202124] font-display">Order summary</h2>
                <span className="text-xs text-[#64748b]">
                  {cartItems.length} {cartItems.length === 1 ? 'item' : 'items'}
                </span>
              </div>

              <div className="divide-y divide-[#f1f3f4] max-h-72 overflow-y-auto">
                {cartItems.map((item) => (
                  <div key={item.id} className="py-3 flex items-center gap-3 min-w-0">
                    <img
                      src={resolveCoverUrl(item.coverImage, 240)}
                      alt={`${item.title} cover`}
                      width={40}
                      height={54}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_BOOK_COVER;
                      }}
                      className="w-10 h-14 object-cover rounded-lg bg-[#f8f9fa] border border-[#e2e8f0] flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-[#202124] line-clamp-2 leading-snug">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[#64748b] truncate mt-0.5">
                        {item.isBundle
                          ? `Bundle · ${item.books?.length || 0} books`
                          : item.author}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[#202124] flex-shrink-0">
                      {formatPrice(getEffectivePrice(item) * (item.quantity || 1))}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-4 mt-2 border-t border-[#e8eaed] space-y-2 text-xs sm:text-sm">
                <div className="flex justify-between text-[#64748b]">
                  <span>Subtotal</span>
                  <span className="text-[#202124] font-medium">{formatPrice(liveTotal)}</span>
                </div>
                <div className="flex justify-between text-[#64748b]">
                  <span>Digital delivery</span>
                  <span className="text-[#16a34a] font-medium">Free</span>
                </div>
                <div className="flex justify-between items-baseline pt-3 border-t border-[#e8eaed]">
                  <span className="text-sm font-semibold text-[#202124]">Total due</span>
                  <div className="text-right">
                    <span className="text-lg font-bold text-[#202124] font-display">
                      {formatPrice(liveTotal)}
                    </span>
                    {currency !== 'KES' && (
                      <p className="text-[11px] text-[#64748b] mt-0.5">
                        Settled as {formatKes(liveTotal)}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* App-Style Sticky Mobile Bottom Pay Bar (Always Under Thumb) */}
      <div
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#dadce0] px-4 pt-3 shadow-[0_-4px_18px_rgba(32,33,36,0.08)]"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <button
          type="button"
          onClick={() => submitCheckout()}
          disabled={isSubmitDisabled}
          className={`w-full min-h-[48px] py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 text-white transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] ${
            paymentMethod === 'paystack'
              ? 'bg-[#1E90FF] hover:bg-[#167CD9]'
              : 'bg-[#16a34a] hover:bg-[#15803d]'
          }`}
        >
          {isProcessing || isQuoteLoading ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Lock className="w-4 h-4" />
          )}
          <span>{payButtonLabel}</span>
        </button>
      </div>
    </div>
  );
}
