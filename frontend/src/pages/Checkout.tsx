import { useState, useEffect, useRef, type FormEvent, type ChangeEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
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
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useFlashSale } from '../context/FlashSaleContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatPrice } from '../utils/currency';
import { createOrder, quoteOrder } from '../services/api';
import { API_BASE_URL, authHeader } from '../services/api/client';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../utils/imageUrl';
import SEO from '../components/seo/SEO';
import Button from '../components/ui/Button';
import type { CartItem, FlashPricing } from '../types';

interface PurchasedBookItem {
  id: string;
  title: string;
  pdfUrl?: string | null;
  coverImage?: string | null;
}

async function pollPaymentStatus(paymentId: string, token?: string) {
  try {
    const res = await fetch(`${API_BASE_URL}/payments/status/${paymentId}`, {
      headers: { ...authHeader(token) },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.payment;
  } catch {
    return null;
  }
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

function PageWrap({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[80vh] bg-white flex items-center justify-center p-4 py-12">
      {children}
    </div>
  );
}

/** Minimalist Material 3 3-Step Checkout Stepper */
function CheckoutProgress({ stage }: { stage: 1 | 2 | 3 | 4 }) {
  const steps = [
    { label: 'M-Pesa number', activeAt: 1 },
    { label: 'Approve PIN', activeAt: 3 },
    { label: 'Download', activeAt: 4 },
  ];

  const mappedStep = stage <= 2 ? 1 : stage === 3 ? 2 : 3;

  return (
    <div className="w-full max-w-md mx-auto mb-8">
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

  const [syncedQuoteTotal, setSyncedQuoteTotal] = useState<number | null>(null);
  const [isQuoteLoading, setIsQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');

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

  const [isProcessing, setIsProcessing] = useState(false);
  const [orderComplete, setOrderComplete] = useState(false);
  const [paymentFailed, setPaymentFailed] = useState(false);
  const [failureReason, setFailureReason] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [phoneError, setPhoneError] = useState('');

  const [purchasedBooks, setPurchasedBooks] = useState<PurchasedBookItem[]>([]);
  const [confirmedReceipt, setConfirmedReceipt] = useState<string | null>(null);

  const [pendingPaymentId, setPendingPaymentId] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [pollCount, setPollCount] = useState(0);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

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
        const payment = await pollPaymentStatus(paymentId, user?.token);
        if (!payment) return;
        if (payment.status === 'completed') {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsPolling(false);
          setConfirmedReceipt(payment.mpesa_receipt_number || payment.mpesaReceipt || null);

          const confirmedBooks: PurchasedBookItem[] = (payment.orders?.items || [])
            .map((it: Record<string, any>) => ({
              id: it.book_id || it.books?.id,
              title: it.books?.title || 'eBook',
              pdfUrl: it.books?.pdf_url || null,
              coverImage: it.books?.cover_url || null,
            }))
            .filter((b: PurchasedBookItem) => Boolean(b.pdfUrl));

          setPurchasedBooks(confirmedBooks);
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

  const phoneValidation = validateKenyanPhone(phoneNumber);
  const isPhoneValid = phoneNumber.trim().length >= 9 && phoneValidation.valid;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const val = validateKenyanPhone(phoneNumber);
    if (!val.valid) {
      setPhoneError(val.error || 'Invalid phone number');
      return;
    }
    if (!user) {
      error('Sign in to complete checkout');
      openAuthModal({ redirectPath: '/checkout' });
      return;
    }
    setIsProcessing(true);
    setPaymentFailed(false);
    setFailureReason('');
    try {
      const orderResult = await createOrder(
        {
          items: cartItems.map((item) =>
            item.isBundle
              ? { bundleId: item.bundleId || item.id, isBundle: true, quantity: item.quantity || 1 }
              : { bookId: item.id, quantity: item.quantity || 1 }
          ),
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
    setPollCount(0);
    setPurchasedBooks([]);
    setOrderComplete(false);
  };

  // ── Empty cart ─────────────────────────────────────────────────────────────
  if (cartItems.length === 0 && !orderComplete && !pendingPaymentId) {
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
          <CheckoutProgress stage={4} />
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
              <div className="mb-6 px-4 py-3 rounded-xl bg-[#f8f9fa] border border-[#dadce0] flex items-center justify-between text-left">
                <div>
                  <p className="text-[10px] font-semibold text-[#64748b] uppercase tracking-wider">
                    M-Pesa receipt
                  </p>
                  <p className="font-mono text-sm font-semibold text-[#202124] mt-0.5">
                    {confirmedReceipt}
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-[#16a34a] bg-[#16a34a]/10 px-2.5 py-1 rounded-full">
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
                        src={resolveCoverUrl(book.coverImage)}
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
          <CheckoutProgress stage={3} />
          <div className="bg-white border border-[#dc2626]/30 rounded-2xl p-6 sm:p-8 text-center">
            <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center bg-[#dc2626]/10 text-[#dc2626]">
              <XCircle className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-semibold text-[#202124] mb-2 font-display">
              Payment not completed
            </h1>
            <p className="text-xs sm:text-sm text-[#64748b] mb-6 leading-relaxed">
              {failureReason ||
                'The M-Pesa request was cancelled or timed out. No funds were deducted.'}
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
          <CheckoutProgress stage={3} />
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
              Cancel or change number
            </button>
          </div>
        </div>
      </PageWrap>
    );
  }

  // ── Main Minimalist Checkout View ──────────────────────────────────────────
  return (
    <div className="min-h-screen bg-white py-8 sm:py-12">
      <SEO title="Checkout — M-Pesa | MidusaElibrary" noindex={true} />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <Link
          to="/cart"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748b] hover:text-[#1E90FF] transition-colors mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to cart</span>
        </Link>

        <h1 className="text-2xl sm:text-3xl font-semibold text-[#202124] tracking-tight mb-6 font-display">
          Checkout
        </h1>

        <CheckoutProgress stage={isProcessing ? 2 : 1} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Clean M-Pesa Payment Panel */}
          <div className="lg:col-span-7">
            <div className="bg-white border border-[#dadce0] rounded-2xl p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3 pb-5 mb-6 border-b border-[#e8eaed]">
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
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#16a34a] bg-[#16a34a]/10 px-2.5 py-1 rounded-full">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Secure</span>
                </span>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label
                      htmlFor="mpesa-phone"
                      className="text-xs font-medium text-[#202124]"
                    >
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
                      value={phoneNumber}
                      onChange={handlePhoneChange}
                      placeholder="0712 345 678"
                      required
                      disabled={isProcessing}
                      className="flex-1 px-4 py-3 text-sm bg-white text-[#202124] placeholder-[#64748b] focus:outline-none"
                    />
                  </div>

                  {phoneError && (
                    <p className="mt-2 text-xs text-[#dc2626] flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{phoneError}</span>
                    </p>
                  )}
                </div>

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
                    Boolean(quoteError)
                  }
                  className="w-full py-3.5 rounded-full text-sm font-semibold flex items-center justify-center gap-2 bg-[#16a34a] hover:bg-[#15803d] text-white transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer active:scale-[0.99]"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Sending prompt…</span>
                    </>
                  ) : isQuoteLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Verifying live total…</span>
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
                  <span>Encrypted</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#16a34a]" />
                  <span>Official M-Pesa</span>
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
            <div className="bg-white border border-[#dadce0] rounded-2xl p-6">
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
                      src={resolveCoverUrl(item.coverImage)}
                      alt={`${item.title} cover`}
                      width={40}
                      height={54}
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
                  <span className="text-lg font-bold text-[#16a34a] font-display">
                    {formatPrice(liveTotal)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
