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
  Phone,
  CreditCard,
  Globe,
  Mail,
  ExternalLink,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useFlashSale } from '../context/FlashSaleContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  formatPrice,
  formatCurrencyEstimate,
  detectRegionalPaymentPreference,
  DISPLAY_CURRENCIES,
  FALLBACK_EXCHANGE_RATES,
} from '../utils/currency';
import {
  createOrder,
  quoteOrder,
  getPaymentConfig,
  verifyPaystackPayment,
  getPaymentStatus,
  type PaymentPublicConfig,
} from '../services/api';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../utils/imageUrl';
import SEO from '../components/seo/SEO';
import Button from '../components/ui/Button';
import type { CartItem, FlashPricing } from '../types';

type PaymentMethodTab = 'mpesa' | 'paystack';

interface PurchasedBookItem {
  id: string;
  title: string;
  pdfUrl?: string | null;
  coverImage?: string | null;
}

function validateKenyanPhone(input: string): { valid: boolean; clean?: string; error?: string } {
  const digits = input.trim().replace(/\D/g, '');
  if (!digits) return { valid: false, error: 'Phone number is required' };
  if (digits.startsWith('254') && digits.length === 12) return { valid: true, clean: digits };
  if ((digits.startsWith('07') || digits.startsWith('01')) && digits.length === 10)
    return { valid: true, clean: '254' + digits.substring(1) };
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9)
    return { valid: true, clean: '254' + digits };
  return { valid: false, error: 'Enter a valid Kenyan number (e.g. 0712 345 678)' };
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

function PageWrap({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[80vh] bg-white flex items-center justify-center p-4 py-10 sm:py-12">
      {children}
    </div>
  );
}

/** Minimalist Material 3 3-Step Checkout Stepper */
function CheckoutProgress({
  stage,
  method,
}: {
  stage: 1 | 2 | 3 | 4;
  method: PaymentMethodTab;
}) {
  const steps =
    method === 'paystack'
      ? [
          { label: 'Payment method', activeAt: 1 },
          { label: 'Verify card', activeAt: 3 },
          { label: 'Download', activeAt: 4 },
        ]
      : [
          { label: 'M-Pesa number', activeAt: 1 },
          { label: 'Approve PIN', activeAt: 3 },
          { label: 'Download', activeAt: 4 },
        ];

  const mappedStep = stage <= 2 ? 1 : stage === 3 ? 2 : 3;

  return (
    <div className="w-full max-w-md mx-auto mb-7 sm:mb-8">
      <div className="relative flex items-center justify-between">
        <div className="absolute left-5 right-5 top-3.5 h-[2px] bg-[#e8eaed]">
          <div
            className="h-full bg-[#1E90FF] transition-all duration-500"
            style={{ width: mappedStep === 1 ? '0%' : mappedStep === 2 ? '50%' : '100%' }}
          />
        </div>

        {steps.map((s, idx) => {
          const stepNum = idx + 1;
          const isDone = stepNum < mappedStep || stage === 4;
          const isActive = stepNum === mappedStep && stage !== 4;

          return (
            <div key={s.label} className="flex flex-col items-center gap-1.5 z-10">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold transition-all ${
                  isDone
                    ? 'bg-[#16a34a] text-white'
                    : isActive
                    ? 'bg-[#1E90FF] text-white ring-4 ring-[#1E90FF]/15'
                    : 'bg-white border border-[#dadce0] text-[#64748b]'
                }`}
              >
                {isDone ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : stepNum}
              </div>
              <span
                className={`text-[11px] font-medium whitespace-nowrap ${
                  isDone
                    ? 'text-[#16a34a]'
                    : isActive
                    ? 'text-[#202124] font-semibold'
                    : 'text-[#64748b]'
                }`}
              >
                {s.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Checkout() {
  const { cart, clearCart, syncCartPrices } = useCart();
  const { getDiscountedPrice } = useFlashSale();
  const { user, openAuthModal } = useAuth();
  const { success, error } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  // Regional detection for international shoppers
  const regionalRef = useRef(detectRegionalPaymentPreference());

  // Payment method & gateway config state
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodTab>('mpesa');
  const [paymentConfig, setPaymentConfig] = useState<PaymentPublicConfig | null>(null);
  const [displayCurrency, setDisplayCurrency] = useState<string>(
    regionalRef.current.suggestedCurrency || 'USD'
  );
  const [buyerEmail, setBuyerEmail] = useState<string>(user?.email || '');
  const [emailError, setEmailError] = useState('');

  // Authoritative quote state
  const [syncedQuoteTotal, setSyncedQuoteTotal] = useState<number | null>(null);
  const [isQuoteLoading, setIsQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  // Processing & status state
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

  const [pendingPaymentId, setPendingPaymentId] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [pollCount, setPollCount] = useState(0);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const verifiedRefOnce = useRef<string | null>(null);

  // Keep buyer email synced when user logs in
  useEffect(() => {
    if (user?.email && !buyerEmail) {
      setBuyerEmail(user.email);
    }
  }, [user?.email, buyerEmail]);

  // Fetch live payment gateway config & indicative FX rates
  useEffect(() => {
    let active = true;
    getPaymentConfig().then((cfg) => {
      if (!active) return;
      setPaymentConfig(cfg);
      // Auto-select International Paystack tab for non-Kenyan visitors when Paystack is enabled
      if (cfg.paystack?.enabled && !regionalRef.current.isLikelyKenya) {
        setPaymentMethod('paystack');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Handle Paystack return redirect (?reference=MEL-... or ?trxref=MEL-...)
  const paystackReturnRef = searchParams.get('reference') || searchParams.get('trxref') || '';
  useEffect(() => {
    if (!paystackReturnRef || verifiedRefOnce.current === paystackReturnRef) return;
    verifiedRefOnce.current = paystackReturnRef;

    let active = true;
    setPaymentMethod('paystack');
    setIsVerifyingPaystack(true);
    setPaymentFailed(false);
    setFailureReason('');

    const verifyWithRetry = async (attempt = 1): Promise<void> => {
      try {
        const payment = await verifyPaystackPayment(paystackReturnRef, user?.token);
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
  const exchangeRates = paymentConfig?.exchangeRates || FALLBACK_EXCHANGE_RATES;
  const paystackEnabled = Boolean(paymentConfig?.paystack?.enabled);
  const paystackMode = paymentConfig?.paystack?.mode || 'unconfigured';

  // Authoritative backend quote sync on load/change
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

    quoteOrder(items, user?.token)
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
  }, [checkoutCartKey, user?.token, syncCartPrices]);

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, []);

  const startPolling = (paymentId: string) => {
    setIsPolling(true);
    setPollCount(0);
    let count = 0;
    pollIntervalRef.current = setInterval(async () => {
      count++;
      setPollCount(count);
      try {
        const payment = await getPaymentStatus(paymentId, user?.token);
        if (!payment) return;
        if (payment.status === 'completed') {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsPolling(false);
          setConfirmedReceipt(payment.mpesa_receipt_number || payment.mpesaReceipt || null);
          setConfirmedMethod('mpesa');
          setPurchasedBooks(extractConfirmedBooks(payment));
          setOrderComplete(true);
          clearCart();
          success('Payment confirmed');
        } else if (payment.status === 'failed') {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsPolling(false);
          setPaymentFailed(true);
          setFailureReason(payment.result_desc || 'Payment was cancelled or timed out.');
          error('Payment not completed');
        }
        if (count >= 24) {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsPolling(false);
          setPaymentFailed(true);
          setFailureReason('Payment timed out without confirmation.');
        }
      } catch (pollErr: unknown) {
        const msg = pollErr instanceof Error ? pollErr.message : String(pollErr);
        console.warn('Status check notice:', msg);
      }
    }, 4500);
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

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!user) {
      error('Sign in to complete checkout');
      openAuthModal({ redirectPath: '/checkout' });
      return;
    }

    const orderItemsPayload = cartItems.map((item) =>
      item.isBundle
        ? { bundleId: item.bundleId || item.id, isBundle: true, quantity: item.quantity || 1 }
        : { bookId: item.id, quantity: item.quantity || 1 }
    );

    // ── Branch A: International Paystack Flow ──
    if (paymentMethod === 'paystack') {
      const cleanEmail = buyerEmail.trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) {
        setEmailError('Enter a valid email address for your digital receipt');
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
            displayCurrency,
          },
          user.token
        );

        if (orderResult?.amount !== undefined) {
          setSyncedQuoteTotal(Number(orderResult.amount));
        }

        const authorizationUrl = orderResult?.payment?.authorizationUrl;
        if (!authorizationUrl) {
          throw new Error('Unable to launch Paystack checkout. Please try again.');
        }

        // Redirect cleanly to Paystack's PCI-DSS hosted checkout (supports 3DS2, Visa, Mastercard, Apple Pay)
        window.location.assign(authorizationUrl);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to start international checkout';
        error(msg);
        setIsProcessing(false);
      }
      return;
    }

    // ── Branch B: Direct M-Pesa STK Push Flow ──
    const val = validateKenyanPhone(phoneNumber);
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
        },
        user.token
      );
      if (orderResult?.amount !== undefined) {
        setSyncedQuoteTotal(Number(orderResult.amount));
      }
      const paymentId = orderResult.payment?.paymentId;
      if (paymentId) {
        setPendingPaymentId(paymentId);
        startPolling(paymentId);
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

  const handleRetry = () => {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    setPaymentFailed(false);
    setFailureReason('');
    setPendingPaymentId(null);
    setIsPolling(false);
    setIsVerifyingPaystack(false);
    setPollCount(0);
    setPurchasedBooks([]);
    setOrderComplete(false);
  };

  // ── Verifying Paystack Return ──────────────────────────────────────────────
  if (isVerifyingPaystack) {
    return (
      <PageWrap>
        <SEO title="Verifying Payment | MidusaElibrary" noindex={true} />
        <div className="max-w-md w-full">
          <CheckoutProgress stage={3} method="paystack" />
          <div className="bg-white border border-[#dadce0] rounded-2xl p-6 sm:p-8 text-center">
            <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center bg-[#E8F3FF] text-[#1E90FF]">
              <RefreshCw className="w-6 h-6 animate-spin" />
            </div>
            <h1 className="text-xl font-semibold text-[#202124] mb-1.5 font-display">
              Verifying your payment
            </h1>
            <p className="text-xs sm:text-sm text-[#64748b] max-w-xs mx-auto leading-relaxed">
              Confirming your transaction with Paystack and unlocking your eBook downloads…
            </p>
          </div>
        </div>
      </PageWrap>
    );
  }

  // ── Empty cart ─────────────────────────────────────────────────────────────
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

  // ── Payment confirmed ──────────────────────────────────────────────────────
  if (orderComplete) {
    return (
      <PageWrap>
        <SEO title="Payment Confirmed | MidusaElibrary" noindex={true} />
        <div className="max-w-md w-full">
          <CheckoutProgress stage={4} method={confirmedMethod} />
          <div className="bg-white border border-[#dadce0] rounded-2xl p-6 sm:p-8 text-center">
            <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center bg-[#16a34a]/10 text-[#16a34a]">
              <Check className="w-7 h-7 stroke-[2.5]" />
            </div>

            <h1 className="text-2xl font-semibold text-[#202124] mb-1.5 font-display">
              Payment confirmed
            </h1>
            <p className="text-xs sm:text-sm text-[#64748b] mb-6">
              Your eBooks are ready to download and saved to your library.
            </p>

            {confirmedReceipt && (
              <div className="mb-6 px-4 py-3 rounded-xl bg-[#f8f9fa] border border-[#dadce0] flex items-center justify-between text-left gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold text-[#64748b] uppercase tracking-wider">
                    {confirmedMethod === 'paystack' ? 'Paystack reference' : 'M-Pesa receipt'}
                  </p>
                  <p className="font-mono text-xs sm:text-sm font-semibold text-[#202124] mt-0.5 truncate">
                    {confirmedReceipt}
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-[#16a34a] bg-[#16a34a]/10 px-2.5 py-1 rounded-full flex-shrink-0">
                  Verified
                </span>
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
                    className={`w-full py-3 px-4 rounded-full text-xs sm:text-sm flex items-center gap-3 bg-[#16a34a] hover:bg-[#15803d] text-white font-medium transition-colors cursor-pointer ${
                      !book.pdfUrl ? 'pointer-events-none opacity-60' : ''
                    }`}
                  >
                    {book.coverImage && (
                      <img
                        src={resolveCoverUrl(book.coverImage, 120)}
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

            <div className="pt-4 border-t border-[#e8eaed] flex items-center justify-center gap-5 text-xs">
              <Link to="/dashboard" className="font-medium text-[#1E90FF] hover:underline">
                Go to My Library
              </Link>
              <Link to="/library" className="text-[#64748b] hover:text-[#202124]">
                Browse more
              </Link>
            </div>
          </div>
        </div>
      </PageWrap>
    );
  }

  // ── Payment failed ─────────────────────────────────────────────────────────
  if (paymentFailed) {
    return (
      <PageWrap>
        <SEO title="Payment Not Completed | MidusaElibrary" noindex={true} />
        <div className="max-w-md w-full">
          <CheckoutProgress stage={3} method={paymentMethod} />
          <div className="bg-white border border-[#dc2626]/30 rounded-2xl p-6 sm:p-8 text-center">
            <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center bg-[#dc2626]/10 text-[#dc2626]">
              <XCircle className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-semibold text-[#202124] mb-2 font-display">
              Payment not completed
            </h1>
            <p className="text-xs sm:text-sm text-[#64748b] mb-6 leading-relaxed">
              {failureReason ||
                'The payment request was cancelled or timed out. No funds were deducted.'}
            </p>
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
        </div>
      </PageWrap>
    );
  }

  // ── Awaiting M-Pesa PIN ────────────────────────────────────────────────────
  if (pendingPaymentId && isPolling) {
    const elapsed = pollCount * 5;
    const progressPct = Math.min((elapsed / 60) * 100, 100);

    return (
      <PageWrap>
        <SEO title="Confirm M-Pesa PIN | MidusaElibrary" noindex={true} />
        <div className="max-w-md w-full">
          <CheckoutProgress stage={3} method="mpesa" />
          <div className="bg-white border border-[#dadce0] rounded-2xl p-6 sm:p-8">
            <div className="flex flex-col items-center mb-6 text-center">
              <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#16a34a]/10 text-[#16a34a] mb-4">
                <Smartphone className="w-7 h-7" />
              </div>

              <h1 className="text-xl font-semibold text-[#202124] mb-1.5 font-display">
                Check your phone
              </h1>
              <p className="text-xs sm:text-sm text-[#64748b] max-w-xs leading-relaxed">
                Enter your M-Pesa PIN on{' '}
                <strong className="text-[#202124] font-mono">{phoneNumber}</strong> to pay{' '}
                <strong className="text-[#202124]">{formatPrice(liveTotal)}</strong>.
              </p>
            </div>

            <div className="mb-5">
              <div className="flex justify-between text-xs text-[#64748b] mb-2">
                <span className="flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#1E90FF]" />
                  Waiting for confirmation…
                </span>
                <span className="font-mono">{elapsed}s</span>
              </div>
              <div className="w-full bg-[#e8eaed] rounded-full overflow-hidden h-1.5">
                <div
                  className="h-full bg-[#16a34a] rounded-full transition-all duration-1000"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between px-4 py-3 bg-[#f8f9fa] border border-[#e8eaed] rounded-xl mb-5">
              <span className="text-xs text-[#64748b]">Amount</span>
              <span className="text-base font-bold text-[#16a34a] font-display">
                {formatPrice(liveTotal)}
              </span>
            </div>

            <button
              type="button"
              onClick={handleRetry}
              className="w-full text-xs text-[#64748b] hover:text-[#dc2626] transition-colors cursor-pointer py-1.5 text-center font-medium"
            >
              Cancel or change payment method
            </button>
          </div>
        </div>
      </PageWrap>
    );
  }

  // ── Main Minimalist Dual-Gateway Checkout View ─────────────────────────────
  const estimatedForeignTotal = formatCurrencyEstimate(liveTotal, displayCurrency, exchangeRates);

  return (
    <div className="min-h-screen bg-white py-6 sm:py-12">
      <SEO title="Checkout — M-Pesa & International Cards | MidusaElibrary" noindex={true} />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <Link
          to="/cart"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748b] hover:text-[#1E90FF] transition-colors mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to cart</span>
        </Link>

        <h1 className="text-2xl sm:text-3xl font-semibold text-[#202124] tracking-tight mb-5 sm:mb-6 font-display">
          Checkout
        </h1>

        <CheckoutProgress stage={isProcessing ? 2 : 1} method={paymentMethod} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
          {/* Left: Dual-Gateway Payment Panel */}
          <div className="lg:col-span-7">
            <div className="bg-white border border-[#dadce0] rounded-2xl p-5 sm:p-8">
              {/* Dual Gateway Selector Tabs */}
              <div className="mb-6">
                <p className="text-xs font-medium text-[#64748b] mb-2.5">
                  Choose payment method
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('mpesa');
                      setEmailError('');
                    }}
                    className={`flex items-center gap-2.5 p-3 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      paymentMethod === 'mpesa'
                        ? 'border-[#16a34a] bg-[#16a34a]/[0.04] ring-2 ring-[#16a34a]/15'
                        : 'border-[#dadce0] bg-white hover:bg-[#f8f9fa]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                        paymentMethod === 'mpesa'
                          ? 'bg-[#16a34a] text-white'
                          : 'bg-[#f1f3f4] text-[#5f6368]'
                      }`}
                    >
                      <Smartphone className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-[#202124] truncate font-display">
                        M-Pesa
                      </p>
                      <p className="text-[11px] text-[#64748b] truncate">Kenya · STK Push</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('paystack');
                      setPhoneError('');
                    }}
                    className={`flex items-center gap-2.5 p-3 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      paymentMethod === 'paystack'
                        ? 'border-[#1E90FF] bg-[#E8F3FF]/45 ring-2 ring-[#1E90FF]/15'
                        : 'border-[#dadce0] bg-white hover:bg-[#f8f9fa]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                        paymentMethod === 'paystack'
                          ? 'bg-[#1E90FF] text-white'
                          : 'bg-[#f1f3f4] text-[#5f6368]'
                      }`}
                    >
                      <Globe className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-[#202124] truncate font-display">
                        Card / Global
                      </p>
                      <p className="text-[11px] text-[#64748b] truncate">Visa · Apple Pay</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Active Method Header */}
              {paymentMethod === 'mpesa' ? (
                <div className="flex items-center justify-between gap-3 pb-5 mb-5 border-b border-[#e8eaed]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#16a34a]/10 text-[#16a34a] flex items-center justify-center flex-shrink-0">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-[#202124] font-display">
                        Lipa Na M-Pesa
                      </h2>
                      <p className="text-xs text-[#64748b]">
                        Instant STK push to your Safaricom phone
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#16a34a] bg-[#16a34a]/10 px-2.5 py-1 rounded-full flex-shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Secure</span>
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 pb-5 mb-5 border-b border-[#e8eaed]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#E8F3FF] text-[#1E90FF] flex items-center justify-center flex-shrink-0">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-[#202124] font-display">
                        International Card &amp; Paystack
                      </h2>
                      <p className="text-xs text-[#64748b]">
                        Visa, Mastercard, Apple Pay &amp; mobile money worldwide
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E90FF] bg-[#E8F3FF] px-2.5 py-1 rounded-full flex-shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{paystackMode === 'test' ? 'Test Mode' : 'Paystack'}</span>
                  </span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                {paymentMethod === 'mpesa' ? (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label htmlFor="mpesa-phone" className="text-xs font-medium text-[#202124]">
                        M-Pesa phone number
                      </label>
                      {isPhoneValid && (
                        <span className="text-xs font-medium text-[#16a34a] inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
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
                      <div className="flex items-center gap-1.5 px-3.5 py-3 bg-[#f8f9fa] border-r border-[#e8eaed] flex-shrink-0">
                        <Phone className="w-3.5 h-3.5 text-[#64748b]" />
                        <span className="text-xs font-semibold text-[#202124]">+254</span>
                      </div>
                      <input
                        id="mpesa-phone"
                        type="tel"
                        inputMode="tel"
                        value={phoneNumber}
                        onChange={handlePhoneChange}
                        placeholder="0712 345 678"
                        required
                        disabled={isProcessing}
                        className="flex-1 px-4 py-3 text-base sm:text-sm bg-white text-[#202124] placeholder-[#64748b] focus:outline-none"
                      />
                    </div>

                    {phoneError && (
                      <p className="mt-2 text-xs text-[#dc2626] flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>{phoneError}</span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* International Email Receipt Input */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label htmlFor="paystack-email" className="text-xs font-medium text-[#202124]">
                          Receipt &amp; download email
                        </label>
                        {isValidEmail(buyerEmail) && (
                          <span className="text-xs font-medium text-[#16a34a] inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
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
                        <div className="flex items-center px-3.5 py-3 bg-[#f8f9fa] border-r border-[#e8eaed] flex-shrink-0">
                          <Mail className="w-4 h-4 text-[#64748b]" />
                        </div>
                        <input
                          id="paystack-email"
                          type="email"
                          value={buyerEmail}
                          onChange={handleEmailChange}
                          placeholder="you@example.com"
                          required
                          disabled={isProcessing}
                          className="flex-1 px-4 py-3 text-base sm:text-sm bg-white text-[#202124] placeholder-[#64748b] focus:outline-none"
                        />
                      </div>

                      {emailError && (
                        <p className="mt-2 text-xs text-[#dc2626] flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                          <span>{emailError}</span>
                        </p>
                      )}
                    </div>

                    {/* Transparent Multi-Currency Estimator */}
                    <div className="p-3.5 sm:p-4 rounded-xl bg-[#f8f9fa] border border-[#e8eaed] space-y-2.5">
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <label
                          htmlFor="display-currency"
                          className="text-xs font-medium text-[#202124] inline-flex items-center gap-1.5"
                        >
                          <Globe className="w-3.5 h-3.5 text-[#1E90FF]" />
                          <span>Estimate in your currency</span>
                        </label>
                        <select
                          id="display-currency"
                          value={displayCurrency}
                          onChange={(e) => setDisplayCurrency(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#dadce0] bg-white text-xs font-semibold text-[#202124] focus:outline-none focus:border-[#1E90FF] cursor-pointer"
                        >
                          {DISPLAY_CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-baseline justify-between gap-2 pt-1">
                        <span className="text-xs text-[#64748b]">Estimated total</span>
                        <span className="text-sm font-bold text-[#202124] font-display">
                          ≈ {estimatedForeignTotal}
                        </span>
                      </div>

                      <p className="text-[11px] text-[#64748b] leading-relaxed">
                        Paystack processes your card securely in{' '}
                        <strong className="text-[#202124]">KES ({formatPrice(liveTotal)})</strong>.
                        International Visa, Mastercard &amp; Apple Pay cards convert automatically at your bank&apos;s rate.
                      </p>
                    </div>

                    {/* Supported Payment Badges */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#5f6368]">
                      {['Visa', 'Mastercard', 'Apple Pay', '3D Secure', 'Mobile Money'].map(
                        (badge) => (
                          <span
                            key={badge}
                            className="px-2.5 py-1 rounded-full bg-white border border-[#dadce0]"
                          >
                            {badge}
                          </span>
                        )
                      )}
                    </div>

                    {paymentConfig && !paystackEnabled && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600" />
                        <span>
                          International Paystack checkout is awaiting server API keys (
                          <code className="font-mono text-[11px]">PAYSTACK_SECRET_KEY</code>). You can pay with M-Pesa right now.
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {quoteError && (
                  <div className="p-3 rounded-xl bg-[#dc2626]/10 border border-[#dc2626]/25 text-xs text-[#dc2626] font-medium">
                    {quoteError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    isProcessing ||
                    isQuoteLoading ||
                    syncedQuoteTotal === null ||
                    Boolean(quoteError) ||
                    (paymentMethod === 'paystack' && Boolean(paymentConfig) && !paystackEnabled)
                  }
                  className={`w-full min-h-[48px] py-3.5 rounded-full text-sm font-semibold flex items-center justify-center gap-2 text-white transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] ${
                    paymentMethod === 'paystack'
                      ? 'bg-[#1E90FF] hover:bg-[#167CD9]'
                      : 'bg-[#16a34a] hover:bg-[#15803d]'
                  }`}
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>
                        {paymentMethod === 'paystack'
                          ? 'Redirecting to Paystack…'
                          : 'Sending prompt…'}
                      </span>
                    </>
                  ) : isQuoteLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Verifying live total…</span>
                    </>
                  ) : paymentMethod === 'paystack' ? (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>
                        Pay {formatPrice(liveTotal)}
                        {displayCurrency !== 'KES' ? ` (≈ ${estimatedForeignTotal})` : ''}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                    </>
                  ) : (
                    <>
                      <Smartphone className="w-4 h-4" />
                      <span>Pay {formatPrice(liveTotal)} with M-Pesa</span>
                    </>
                  )}
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 mt-6 pt-5 border-t border-[#e8eaed] text-xs text-[#64748b]">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#1E90FF]" />
                  <span>PCI-DSS Encrypted</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#16a34a]" />
                  <span>{paymentMethod === 'paystack' ? 'Powered by Paystack' : 'Official M-Pesa'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#1E90FF]" />
                  <span>Instant PDF</span>
                </span>
              </div>
            </div>
          </div>

          {/* Right: Clean Order Summary */}
          <div className="lg:col-span-5">
            <div className="bg-white border border-[#dadce0] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between pb-3.5 mb-3 border-b border-[#e8eaed]">
                <h2 className="text-sm font-semibold text-[#202124] font-display">Your order</h2>
                <span className="text-xs text-[#64748b]">
                  {cartItems.length} {cartItems.length === 1 ? 'item' : 'items'}
                </span>
              </div>

              <div className="divide-y divide-[#f1f3f4] max-h-72 overflow-y-auto">
                {cartItems.map((item) => (
                  <div key={item.id} className="py-3 flex items-center gap-3 min-w-0">
                    <img
                      src={resolveCoverUrl(item.coverImage, 120)}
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
                  <span className="text-sm font-semibold text-[#202124]">Total</span>
                  <div className="text-right">
                    <span
                      className={`text-lg font-bold font-display ${
                        paymentMethod === 'paystack' ? 'text-[#1E90FF]' : 'text-[#16a34a]'
                      }`}
                    >
                      {formatPrice(liveTotal)}
                    </span>
                    {paymentMethod === 'paystack' && displayCurrency !== 'KES' && (
                      <p className="text-[11px] text-[#64748b] font-normal">
                        ≈ {estimatedForeignTotal}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
