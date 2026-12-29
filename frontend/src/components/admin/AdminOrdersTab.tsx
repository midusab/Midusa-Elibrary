import { useMemo, useState } from 'react';
import { FiCreditCard, FiDollarSign, FiInfo, FiSmartphone, FiTrash2, FiUserPlus } from 'react-icons/fi';
import Card from '../ui/Card';
import { formatPrice } from '../../utils/currency';
import { assignOrderToUser } from '../../services/api/ordersApi';

function getOrderChannel(ord: any): 'mpesa' | 'paystack' {
  const ch = String(ord?.paymentChannel || ord?.payment?.channel || '').toLowerCase();
  if (ch === 'paystack') return 'paystack';
  const method = String(ord?.paymentMethod || ord?.payment?.paymentMethod || '').toLowerCase();
  if (method === 'paystack' || method.startsWith('paystack')) return 'paystack';
  return 'mpesa';
}

export default function AdminOrdersTab({
  orders,
  filteredOrders,
  orderStatusFilter,
  setOrderStatusFilter,
  handleResetOrders,
  handleDeleteOrder,
  deletingOrderId,
  token,
  onOrderAssigned,
}: any) {
  const [channelFilter, setChannelFilter] = useState<'all' | 'mpesa' | 'paystack'>('all');
  const [assigningOrderId, setAssigningOrderId] = useState<string | null>(null);
  const [assignEmail, setAssignEmail] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignFeedback, setAssignFeedback] = useState<{ orderId: string; text: string; ok: boolean } | null>(null);

  const channelCounts = useMemo(() => {
    let mpesa = 0;
    let paystack = 0;
    for (const o of filteredOrders || []) {
      if (getOrderChannel(o) === 'paystack') paystack += 1;
      else mpesa += 1;
    }
    return { mpesa, paystack };
  }, [filteredOrders]);

  const visibleOrders = useMemo(() => {
    if (channelFilter === 'all') return filteredOrders || [];
    return (filteredOrders || []).filter((o: any) => getOrderChannel(o) === channelFilter);
  }, [filteredOrders, channelFilter]);

  const handleAssignSubmit = async (orderId: string) => {
    const cleanEmail = assignEmail.trim().toLowerCase();
    if (!cleanEmail || !token) return;
    setIsAssigning(true);
    setAssignFeedback(null);
    try {
      const res = await assignOrderToUser(orderId, cleanEmail, token);
      setAssignFeedback({ orderId, text: res.message || 'Linked!', ok: true });
      setAssigningOrderId(null);
      setAssignEmail('');
      onOrderAssigned?.();
    } catch (err: any) {
      setAssignFeedback({ orderId, text: err.message || 'Failed to assign order', ok: false });
    } finally {
      setIsAssigning(false);
    }
  };
  const statusBadge = (status) => {
    if (status === 'completed')
      return 'bg-[#16a34a]/10 text-[#16a34a] border border-[#16a34a]/25';
    if (status === 'pending')
      return 'bg-amber-50 text-amber-700 border border-amber-200';
    return 'bg-[#dc2626]/10 text-[#dc2626] border border-[#dc2626]/25';
  };

  const statusLabel = (status) => {
    if (status === 'completed') return '✓ Paid & Confirmed';
    if (status === 'pending') return '⏳ Awaiting Payment';
    return '✕ ' + status;
  };

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Filter Tabs + Channel Filter + Reset Button */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="overflow-x-auto scrollbar-none">
            <div className="flex items-center gap-2 bg-white p-1.5 rounded-lg border border-slate-200/90 w-fit">
              {['all', 'completed', 'pending', 'failed'].map((st) => (
                <button
                  key={st}
                  onClick={() => setOrderStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-all cursor-pointer whitespace-nowrap ${
                    orderStatusFilter === st
                      ? 'bg-[#1E90FF] text-white'
                      : 'text-[#64748b] hover:text-black hover:bg-slate-100'
                  }`}
                >
                  {st === 'all' ? `All Orders (${orders.length})` : st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border border-slate-200/90 w-fit">
            {[
              { id: 'all', label: 'All Channels' },
              { id: 'mpesa', label: `M-Pesa Till (${channelCounts.mpesa})` },
              { id: 'paystack', label: `Paystack (${channelCounts.paystack})` },
            ].map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setChannelFilter(ch.id as 'all' | 'mpesa' | 'paystack')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  channelFilter === ch.id
                    ? ch.id === 'mpesa'
                      ? 'bg-emerald-600 text-white'
                      : ch.id === 'paystack'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-900 text-white'
                    : 'text-[#64748b] hover:text-black hover:bg-slate-100'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>
        </div>
        {handleResetOrders && (
          <button
            onClick={handleResetOrders}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#dc2626] border border-[#dc2626]/30 bg-[#dc2626]/10 hover:bg-[#dc2626]/15 rounded-lg transition-colors cursor-pointer"
          >
            <FiTrash2 className="w-3.5 h-3.5" />
            Reset Orders Data
          </button>
        )}
      </div>

      {/* Auto-status info banner */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-white border border-slate-200 rounded-lg">
        <FiInfo className="w-4 h-4 text-[#1E90FF] flex-shrink-0 mt-0.5" />
        <p className="text-xs text-[#64748b]">
          <span className="font-semibold text-black">Order statuses are automatic.</span>{' '}
          They are set by M-Pesa Till &amp; Paystack payment confirmations — <span className="text-[#16a34a] font-semibold">completed</span> when paid,{' '}
          <span className="text-amber-700 font-semibold">pending</span> while waiting, and{' '}
          <span className="text-[#dc2626] font-semibold">failed</span> if cancelled. No manual override needed.
        </p>
      </div>

      {/* Orders Table */}
      <Card className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {visibleOrders.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[11px] tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Order ID</th>
                  <th className="py-3.5 px-4">Customer</th>
                  <th className="py-3.5 px-4">Channel</th>
                  <th className="py-3.5 px-4">eBooks</th>
                  <th className="py-3.5 px-4">Amount</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Payment Status</th>
                  {handleDeleteOrder && <th className="py-3.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleOrders.map((ord) => {
                  const channel = getOrderChannel(ord);
                  const isPaystack = channel === 'paystack';
                  const refCode = ord.paymentReference || ord.payment?.reference || null;

                  return (
                  <tr key={ord.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-medium text-slate-500 text-xs">
                      #{ord.id.slice(0, 8)}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-slate-900 text-xs">{ord.user?.fullname || 'Customer'}</p>
                      <p className="text-[11px] text-slate-400">{ord.user?.email || 'No linked account'}</p>
                      {!ord.user && ord.status === 'completed' && token && (
                        <div className="mt-1.5">
                          {assigningOrderId === ord.id ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <input
                                type="email"
                                value={assignEmail}
                                onChange={(e) => setAssignEmail(e.target.value)}
                                placeholder="client@gmail.com"
                                className="px-2 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-900 w-40 focus:outline-none focus:border-[#1E90FF]"
                              />
                              <button
                                type="button"
                                disabled={isAssigning || !assignEmail.trim()}
                                onClick={() => handleAssignSubmit(ord.id)}
                                className="px-2 py-1 rounded bg-[#1E90FF] text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                {isAssigning ? '...' : 'Link'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAssigningOrderId(null);
                                  setAssignEmail('');
                                }}
                                className="px-2 py-1 rounded bg-slate-100 text-slate-600 text-[11px] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setAssigningOrderId(ord.id);
                                setAssignEmail('');
                                setAssignFeedback(null);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E90FF] hover:underline cursor-pointer"
                            >
                              <FiUserPlus className="w-3 h-3" />
                              <span>Link to customer email</span>
                            </button>
                          )}
                          {assignFeedback?.orderId === ord.id && (
                            <p className={`text-[11px] mt-1 font-medium ${assignFeedback.ok ? 'text-emerald-600' : 'text-red-600'}`}>
                              {assignFeedback.text}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${
                          isPaystack
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {isPaystack ? (
                          <FiCreditCard className="w-3 h-3" />
                        ) : (
                          <FiSmartphone className="w-3 h-3" />
                        )}
                        {isPaystack ? 'Paystack' : 'M-Pesa Till'}
                      </span>
                      {refCode && (
                        <p className="font-mono text-[10px] text-slate-400 mt-1 max-w-[130px] truncate" title={refCode}>
                          {refCode}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-0.5 max-w-xs">
                        {(ord.items || []).map((it, idx) => (
                          <p key={idx} className="text-xs text-slate-600 truncate">
                            • {it.book?.title || 'eBook'} ×{it.quantity || 1}
                          </p>
                        ))}
                        {(!ord.items || ord.items.length === 0) && (
                          <span className="text-slate-400 text-xs">Digital Order</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900 text-xs">
                      {formatPrice(ord.amount)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-400">
                      {ord.createdAt ? new Date(ord.createdAt).toLocaleDateString('en-KE') : '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${statusBadge(ord.status)}`}>
                        {statusLabel(ord.status)}
                      </span>
                    </td>
                    {handleDeleteOrder && (
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteOrder(ord)}
                          disabled={deletingOrderId === ord.id}
                          title={`Delete order #${ord.id.slice(0, 8)}`}
                          aria-label={`Delete order #${ord.id.slice(0, 8)}`}
                          className="inline-flex items-center justify-center p-2 rounded-lg text-slate-400 hover:text-[#dc2626] hover:bg-[#dc2626]/10 disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <FiTrash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center">
            <FiDollarSign className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="font-bold text-slate-700 text-sm">No orders found</p>
            <p className="text-xs text-slate-400 mt-0.5">
              Customer orders appear here automatically after M-Pesa Till or Paystack confirmation.
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
