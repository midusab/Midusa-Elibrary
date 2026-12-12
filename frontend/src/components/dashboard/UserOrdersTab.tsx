import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Receipt,
  CheckCircle2,
  Download,
  BookOpen,
  Check,
  Copy,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';

export interface UserOrdersTabProps {
  orders?: any[];
  isLoading?: boolean;
  user?: any;
  onOrderDeleted?: (deletedId: string) => void;
}

export default function UserOrdersTab({
  orders = [],
  isLoading = false,
}: UserOrdersTabProps) {
  const { formatPrice } = useCurrency();
  const [copiedReceipt, setCopiedReceipt] = useState<string | null>(null);

  // Strictly show ONLY successful / completed payments
  const successfulOrders = useMemo(() => {
    return (Array.isArray(orders) ? orders : []).filter((o) => {
      const s = String(o?.status || '').toLowerCase();
      return s === 'completed' || s === 'success' || s === 'paid';
    });
  }, [orders]);

  const totalSpent = useMemo(
    () => successfulOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0),
    [successfulOrders]
  );

  const totalBooksAcquired = useMemo(
    () => successfulOrders.reduce((sum, o) => sum + (o.items?.length || 0), 0),
    [successfulOrders]
  );

  const handleCopyReceipt = (code?: string | null) => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedReceipt(code);
    setTimeout(() => setCopiedReceipt(null), 2000);
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* ── Clean Summary Strip ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 bg-white border border-[#e2e8f0] rounded-2xl shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748b]">Successful Orders</p>
            <h3 className="text-2xl font-extrabold text-[#202124] font-display mt-1">
              {successfulOrders.length}
            </h3>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#E8F3FF] text-[#1E90FF] flex items-center justify-center">
            <Receipt className="w-5 h-5" />
          </div>
        </div>

        <div className="p-5 bg-white border border-[#e2e8f0] rounded-2xl shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748b]">Total Paid</p>
            <h3 className="text-2xl font-extrabold text-[#202124] font-display mt-1">
              {formatPrice(totalSpent)}
            </h3>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="p-5 bg-white border border-[#e2e8f0] rounded-2xl shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748b]">eBooks Unlocked</p>
            <h3 className="text-2xl font-extrabold text-[#202124] font-display mt-1">
              {totalBooksAcquired}
            </h3>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* ── Paid Receipts List ── */}
      {isLoading ? (
        <div className="py-16 text-center bg-white border border-[#e2e8f0] rounded-3xl shadow-xs">
          <div className="w-7 h-7 border-2 border-[#1E90FF] border-t-transparent rounded-full animate-spin mx-auto mb-2.5" />
          <p className="text-xs text-[#64748b] font-medium">Loading your receipts...</p>
        </div>
      ) : successfulOrders.length === 0 ? (
        <div className="py-14 px-6 text-center bg-white border border-[#e2e8f0] rounded-3xl shadow-xs">
          <div className="w-16 h-16 rounded-3xl bg-[#E8F3FF] text-[#1E90FF] flex items-center justify-center mx-auto mb-4">
            <Receipt className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-[#202124] font-display mb-1.5">
            No completed orders yet
          </h3>
          <p className="text-xs sm:text-sm text-[#64748b] max-w-sm mx-auto mb-6 leading-relaxed">
            Your confirmed payment receipts and instant PDF download links will appear here once you complete a purchase.
          </p>
          <Link
            to="/library"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            <span>Explore eBooks</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {successfulOrders.map((order) => {
            const isPaystackOrder = String(order.paymentMethod || '').toLowerCase() === 'paystack';
            const receiptCode = order.mpesaReceipt || order.payment?.mpesaReceipt;
            const dateStr = order.createdAt
              ? new Date(order.createdAt).toLocaleString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Recent';

            return (
              <div
                key={order.id}
                className="p-5 sm:p-6 bg-white border border-[#e2e8f0] rounded-3xl shadow-xs space-y-4"
              >
                {/* Order Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#f1f5f9]">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs sm:text-sm font-bold text-[#202124]">
                          #{order.id.slice(0, 8).toUpperCase()}
                        </span>
                        <span className="text-xs text-[#64748b]">• {dateStr}</span>
                      </div>
                      <p className="text-xs text-[#64748b] mt-0.5">
                        {order.items?.length || 0} {order.items?.length === 1 ? 'eBook' : 'eBooks'} •{' '}
                        {isPaystackOrder ? 'Card / Global Payment' : 'M-Pesa Express'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-start sm:self-auto">
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Paid
                    </span>
                    <span className="text-base sm:text-lg font-extrabold text-[#202124] font-display">
                      {formatPrice(order.amount)}
                    </span>
                  </div>
                </div>

                {/* Receipt Reference Strip */}
                {receiptCode && (
                  <div className="px-4 py-2.5 rounded-2xl bg-[#f8f9fa] border border-[#e2e8f0] flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-semibold uppercase text-[#64748b] tracking-wider flex-shrink-0">
                        {isPaystackOrder ? 'Ref:' : 'Receipt:'}
                      </span>
                      <code className="font-mono font-bold text-[#202124] bg-white px-2.5 py-0.5 rounded-lg border border-[#e2e8f0] truncate">
                        {receiptCode}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyReceipt(receiptCode)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E90FF] hover:underline cursor-pointer flex-shrink-0"
                    >
                      {copiedReceipt === receiptCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* Purchased Items */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(order.items || []).map((it: any, idx: number) => {
                    const book = it.book;
                    return (
                      <div
                        key={idx}
                        className="flex items-center gap-3.5 p-3 rounded-2xl bg-[#f8f9fa] border border-[#eef2f6]"
                      >
                        {book?.coverImage ? (
                          <img
                            src={resolveCoverUrl(book.coverImage, 240)}
                            alt={book.title || 'Book'}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = DEFAULT_BOOK_COVER;
                            }}
                            className="w-12 h-16 object-cover rounded-xl bg-slate-200 flex-shrink-0 border border-[#e2e8f0]"
                          />
                        ) : (
                          <div className="w-12 h-16 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 flex-shrink-0">
                            <BookOpen className="w-5 h-5" />
                          </div>
                        )}

                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs sm:text-sm font-bold text-[#202124] truncate font-display">
                            {book?.title || 'eBook Title'}
                          </h4>
                          <p className="text-[11px] text-[#64748b] truncate">
                            {book?.author || 'Author'}
                          </p>
                          <p className="text-xs font-bold text-[#202124] mt-1">
                            {formatPrice(it.price || book?.price || 0)}
                          </p>
                        </div>

                        {book?.pdfUrl && (
                          <a
                            href={book.pdfUrl}
                            download={`${book.title}.pdf`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs font-semibold transition-colors flex-shrink-0 shadow-xs"
                            title="Download PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">PDF</span>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
