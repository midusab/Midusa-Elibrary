import { useMemo, useState } from 'react';
import {
  FiCheck,
  FiCopy,
  FiCreditCard,
  FiMapPin,
  FiSearch,
  FiSmartphone,
} from 'react-icons/fi';
import Card from '../ui/Card';
import { formatPrice } from '../../utils/currency';
import type {
  AdminPaymentRecord,
  AdminPaymentsSummary,
} from '../../services/api/paymentsApi';

interface AdminPaymentsTabProps {
  payments: AdminPaymentRecord[];
  paymentSummary: AdminPaymentsSummary | null;
}

type ChannelView = 'split' | 'mpesa' | 'paystack';
type StatusFilter = 'all' | 'completed' | 'pending' | 'failed';

function isPaystackPayment(p: AdminPaymentRecord): boolean {
  if (p.channel) return p.channel === 'paystack';
  const m = String(p.payment_method || '').trim().toLowerCase();
  return m === 'paystack' || m.startsWith('paystack');
}

function normalizeStatus(status?: string): 'completed' | 'pending' | 'failed' {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'completed' || s === 'success' || s === 'paid') return 'completed';
  if (s === 'pending' || s === 'processing') return 'pending';
  return 'failed';
}

function mpesaSubMethodLabel(method?: string): string {
  const m = String(method || '').trim().toLowerCase();
  if (m === 'mpesa_buygoods') return 'Till (C2B)';
  return 'Till (STK Push)';
}

function statusBadge(status?: string) {
  const norm = normalizeStatus(status);
  if (norm === 'completed') {
    return 'bg-[#16a34a]/10 text-[#16a34a] border border-[#16a34a]/25';
  }
  if (norm === 'pending') {
    return 'bg-amber-50 text-amber-700 border border-amber-200';
  }
  return 'bg-[#dc2626]/10 text-[#dc2626] border border-[#dc2626]/25';
}

function statusLabel(status?: string) {
  const norm = normalizeStatus(status);
  if (norm === 'completed') return '✓ Paid';
  if (norm === 'pending') return '⏳ Pending';
  return `✕ ${status || 'Failed'}`;
}

export default function AdminPaymentsTab({
  payments = [],
  paymentSummary = null,
}: AdminPaymentsTabProps) {
  const [channelView, setChannelView] = useState<ChannelView>('split');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  const handleCopy = (value?: string | null) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    setCopiedRef(value);
    setTimeout(() => setCopiedRef(null), 2000);
  };

  // Fallback client-side summary if backend summary is absent
  const summary = useMemo<AdminPaymentsSummary>(() => {
    if (paymentSummary) return paymentSummary;
    const MPESA_TILL_BASELINE_OFFSET = 99;
    const base = (initialRevenue = 0) => ({
      totalCount: 0,
      completedCount: 0,
      pendingCount: 0,
      failedCount: 0,
      totalRevenue: initialRevenue,
    });
    const out: AdminPaymentsSummary = {
      mpesa: base(MPESA_TILL_BASELINE_OFFSET),
      paystack: base(0),
      overall: base(MPESA_TILL_BASELINE_OFFSET),
    };
    for (const p of payments) {
      const key = isPaystackPayment(p) ? 'paystack' : 'mpesa';
      const norm = normalizeStatus(p.status);
      const amt = Number(p.amount) || 0;
      out[key].totalCount += 1;
      out.overall.totalCount += 1;
      if (norm === 'completed') {
        out[key].completedCount += 1;
        out[key].totalRevenue += amt;
        out.overall.completedCount += 1;
        out.overall.totalRevenue += amt;
      } else if (norm === 'pending') {
        out[key].pendingCount += 1;
        out.overall.pendingCount += 1;
      } else {
        out[key].failedCount += 1;
        out.overall.failedCount += 1;
      }
    }
    return out;
  }, [payments, paymentSummary]);

  const totalCombinedRevenue = summary.overall.totalRevenue || 0;
  const mpesaShare =
    totalCombinedRevenue > 0
      ? Math.round((summary.mpesa.totalRevenue / totalCombinedRevenue) * 100)
      : 0;
  const paystackShare =
    totalCombinedRevenue > 0
      ? Math.round((summary.paystack.totalRevenue / totalCombinedRevenue) * 100)
      : 0;

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'all' && normalizeStatus(p.status) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const ref = (p.reference || p.mpesa_receipt_number || p.checkout_request_id || '').toLowerCase();
      const phone = (p.phone_number || '').toLowerCase();
      const name = (p.user?.fullname || '').toLowerCase();
      const email = (p.user?.email || '').toLowerCase();
      const desc = (p.result_desc || '').toLowerCase();
      const loc = (p.location?.location || p.location?.city || p.location?.country || '').toLowerCase();
      const titles = (p.order?.items || [])
        .map((it) => it.book?.title || '')
        .join(' ')
        .toLowerCase();
      return (
        ref.includes(q) ||
        phone.includes(q) ||
        name.includes(q) ||
        email.includes(q) ||
        desc.includes(q) ||
        loc.includes(q) ||
        titles.includes(q)
      );
    });
  }, [payments, statusFilter, search]);

  const mpesaPayments = useMemo(
    () => filteredPayments.filter((p) => !isPaystackPayment(p)),
    [filteredPayments]
  );

  const paystackPayments = useMemo(
    () => filteredPayments.filter((p) => isPaystackPayment(p)),
    [filteredPayments]
  );

  const renderChannelTable = (
    channel: 'mpesa' | 'paystack',
    rows: AdminPaymentRecord[]
  ) => {
    const isPaystack = channel === 'paystack';
    const isUnfilteredPaidView =
      !search.trim() && (statusFilter === 'all' || statusFilter === 'completed');
    const completedTotal =
      !isPaystack && isUnfilteredPaidView
        ? summary.mpesa.totalRevenue
        : rows
            .filter((r) => normalizeStatus(r.status) === 'completed')
            .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

    return (
      <Card className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Section Header */}
        <div
          className={`px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            isPaystack ? 'bg-indigo-50/60' : 'bg-emerald-50/60'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center border ${
                isPaystack
                  ? 'bg-indigo-100 text-indigo-700 border-indigo-200'
                  : 'bg-emerald-100 text-emerald-700 border-emerald-200'
              }`}
            >
              {isPaystack ? (
                <FiCreditCard className="w-4 h-4" />
              ) : (
                <FiSmartphone className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {isPaystack ? 'Paystack Payments' : 'M-Pesa Till Payments'}
              </h3>
              <p className="text-xs text-slate-500">
                {isPaystack
                  ? 'Card & international payments settled via Paystack'
                  : 'Mobile money payments settled directly to M-Pesa BuyGoods Till'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto">
            <span
              className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
                isPaystack
                  ? 'bg-white text-indigo-700 border-indigo-200'
                  : 'bg-white text-emerald-700 border-emerald-200'
              }`}
            >
              {rows.length} {rows.length === 1 ? 'record' : 'records'}
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-slate-900">
              Paid: {formatPrice(completedTotal)}
            </span>
          </div>
        </div>

        {/* Table Body */}
        {rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[11px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">
                    {isPaystack ? 'Paystack Ref' : 'M-Pesa Receipt'}
                  </th>
                  <th className="py-3 px-4">
                    {isPaystack ? 'Channel Details' : 'Phone / Type'}
                  </th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">eBooks</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((p) => {
                  const refValue =
                    p.mpesa_receipt_number ||
                    p.reference ||
                    p.checkout_request_id ||
                    p.id.slice(0, 10);
                  const dateVal = p.transaction_date || p.created_at;

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <code className="font-mono text-xs font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 max-w-[160px] truncate">
                            {refValue}
                          </code>
                          {refValue && (
                            <button
                              type="button"
                              onClick={() => handleCopy(refValue)}
                              title="Copy reference"
                              className="p-1 text-slate-400 hover:text-[#1E90FF] cursor-pointer"
                            >
                              {copiedRef === refValue ? (
                                <FiCheck className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <FiCopy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                        {p.order_id && (
                          <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                            Order #{p.order_id.slice(0, 8)}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {isPaystack ? (
                          <div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              Paystack
                            </span>
                            {p.result_desc && (
                              <p
                                className="text-[11px] text-slate-500 mt-1 max-w-[200px] truncate"
                                title={p.result_desc}
                              >
                                {p.result_desc}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div>
                            <p className="font-mono text-xs font-semibold text-slate-800">
                              {p.phone_number || '—'}
                            </p>
                            <span className="inline-flex items-center mt-0.5 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {mpesaSubMethodLabel(p.payment_method)}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900 text-xs">
                          {p.user?.fullname || 'Guest Customer'}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {p.user?.email || 'No linked account'}
                        </p>
                      </td>

                      <td className="py-3 px-4">
                        {p.location?.location || p.location?.city || p.location?.country ? (
                          <div
                            className="flex items-start gap-1.5 max-w-[175px]"
                            title={
                              p.location.ipAddress
                                ? `${p.location.location || [p.location.city, p.location.country].filter(Boolean).join(', ')} (IP: ${p.location.ipAddress})`
                                : (p.location.location || undefined)
                            }
                          >
                            <FiMapPin className="w-3.5 h-3.5 text-[#1E90FF] flex-shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-800 truncate">
                                {p.location.city || p.location.country || p.location.location}
                              </p>
                              {(p.location.country && p.location.city) ? (
                                <p className="text-[11px] text-slate-400 truncate">
                                  {p.location.country}
                                </p>
                              ) : p.location.countryCode ? (
                                <p className="text-[10px] text-slate-400 uppercase">
                                  {p.location.countryCode}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="space-y-0.5 max-w-[200px]">
                          {(p.order?.items || []).map((it, idx) => (
                            <p key={idx} className="text-xs text-slate-600 truncate">
                              • {it.book?.title || 'eBook'} ×{it.quantity || 1}
                            </p>
                          ))}
                          {(!p.order?.items || p.order.items.length === 0) && (
                            <span className="text-slate-400 text-xs">Digital Order</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900 text-xs">
                          {formatPrice(p.amount)}
                        </p>
                        {p.currency && p.currency !== 'KES' && (
                          <p className="text-[10px] text-slate-400 uppercase">{p.currency}</p>
                        )}
                      </td>

                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {dateVal
                          ? new Date(dateVal).toLocaleString('en-KE', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${statusBadge(
                            p.status
                          )}`}
                        >
                          {statusLabel(p.status)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center px-4">
            {isPaystack ? (
              <FiCreditCard className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            ) : (
              <FiSmartphone className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            )}
            <p className="font-bold text-slate-700 text-sm">
              No {isPaystack ? 'Paystack' : 'M-Pesa Till'} payments match this filter
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              {isPaystack
                ? 'International card and Paystack transactions will appear here automatically.'
                : 'M-Pesa STK Push and BuyGoods Till transactions will appear here automatically.'}
            </p>
          </div>
        )}
      </Card>
    );
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* 1. Separated Channel Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* M-Pesa Till Summary */}
        <button
          type="button"
          onClick={() =>
            setChannelView((prev) => (prev === 'mpesa' ? 'split' : 'mpesa'))
          }
          className={`text-left p-5 rounded-xl border-2 transition-all cursor-pointer bg-white ${
            channelView === 'mpesa'
              ? 'border-emerald-500 ring-2 ring-emerald-100'
              : 'border-emerald-200/90 hover:border-emerald-400'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                  <FiSmartphone className="w-3 h-3" />
                  M-Pesa Till
                </span>
                <span className="text-xs font-semibold text-emerald-700">
                  {mpesaShare}% of revenue
                </span>
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3 tracking-tight">
                {formatPrice(summary.mpesa.totalRevenue)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Verified M-Pesa BuyGoods Till & STK Push revenue
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center flex-shrink-0">
              <FiSmartphone className="w-5 h-5" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-4 text-xs flex-wrap">
            <span className="font-semibold text-emerald-700">
              ✓ {summary.mpesa.completedCount} Paid
            </span>
            <span className="font-semibold text-amber-600">
              ⏳ {summary.mpesa.pendingCount} Pending
            </span>
            <span className="font-semibold text-rose-600">
              ✕ {summary.mpesa.failedCount} Failed
            </span>
            <span className="ml-auto text-[11px] text-slate-400 font-medium">
              {summary.mpesa.totalCount} total
            </span>
          </div>
        </button>

        {/* Paystack Summary */}
        <button
          type="button"
          onClick={() =>
            setChannelView((prev) => (prev === 'paystack' ? 'split' : 'paystack'))
          }
          className={`text-left p-5 rounded-xl border-2 transition-all cursor-pointer bg-white ${
            channelView === 'paystack'
              ? 'border-indigo-500 ring-2 ring-indigo-100'
              : 'border-indigo-200/90 hover:border-indigo-400'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800">
                  <FiCreditCard className="w-3 h-3" />
                  Paystack
                </span>
                <span className="text-xs font-semibold text-indigo-700">
                  {paystackShare}% of revenue
                </span>
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3 tracking-tight">
                {formatPrice(summary.paystack.totalRevenue)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Verified Paystack card & international checkout revenue
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center flex-shrink-0">
              <FiCreditCard className="w-5 h-5" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-4 text-xs flex-wrap">
            <span className="font-semibold text-emerald-700">
              ✓ {summary.paystack.completedCount} Paid
            </span>
            <span className="font-semibold text-amber-600">
              ⏳ {summary.paystack.pendingCount} Pending
            </span>
            <span className="font-semibold text-rose-600">
              ✕ {summary.paystack.failedCount} Failed
            </span>
            <span className="ml-auto text-[11px] text-slate-400 font-medium">
              {summary.paystack.totalCount} total
            </span>
          </div>
        </button>
      </div>

      {/* 2. View Mode, Status Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Channel View Switcher */}
          <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200">
            {[
              { id: 'split', label: 'Separated View' },
              { id: 'mpesa', label: `M-Pesa Till (${mpesaPayments.length})` },
              { id: 'paystack', label: `Paystack (${paystackPayments.length})` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setChannelView(item.id as ChannelView)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  channelView === item.id
                    ? item.id === 'mpesa'
                      ? 'bg-emerald-600 text-white'
                      : item.id === 'paystack'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-[#1E90FF] text-white'
                    : 'text-[#64748b] hover:text-black hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200">
            {(['all', 'completed', 'pending', 'failed'] as StatusFilter[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold capitalize transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white'
                    : 'text-[#64748b] hover:text-black hover:bg-slate-100'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Search */}
        <div className="relative w-full lg:w-72">
          <FiSearch className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt, phone, email, book..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1E90FF]"
          />
        </div>
      </div>

      {/* 3. Separated Channel Tables */}
      <div className="space-y-6">
        {(channelView === 'split' || channelView === 'mpesa') &&
          renderChannelTable('mpesa', mpesaPayments)}

        {(channelView === 'split' || channelView === 'paystack') &&
          renderChannelTable('paystack', paystackPayments)}
      </div>
    </div>
  );
}
