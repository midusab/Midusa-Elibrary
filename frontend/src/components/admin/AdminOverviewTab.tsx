import { useState, useMemo, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  FiDollarSign,
  FiSmartphone,
  FiCreditCard,
  FiShoppingBag,
  FiActivity,
  FiUsers,
  FiBook,
  FiTrendingUp,
  FiMousePointer
} from 'react-icons/fi';
import Card from '../ui/Card';
import DynamicTrendChart from './charts/DynamicTrendChart';
import DuoMascot, { type MascotMood } from './DuoMascot';
import { formatPrice } from '../../utils/currency';
import { resolveCoverUrl } from '../../utils/imageUrl';
import type { AdminPaymentsSummary } from '../../services/api/paymentsApi';

/**
 * Colour psychology for KPI cards. Icons keep the brand blue; each card's surface
 * colour carries a motivating emotional cue:
 *  - Revenue  → Emerald: prosperity, growth, "money is flowing"
 *  - Sales    → Amber/Orange: energy, achievement, momentum to close more
 *  - Visits   → Violet: ambition, vision, creative reach
 *  - Readers  → Rose: warmth, belonging, community
 */
interface KpiTheme {
  from: string;
  to: string;
  border: string;
  accent: string;
}

const KPI_THEMES: Record<'mpesa' | 'paystack' | 'sales' | 'visits' | 'readers', KpiTheme> = {
  mpesa:    { from: '#ecfdf5', to: '#ffffff', border: '#a7f3d0', accent: '#10b981' },
  paystack: { from: '#eef2ff', to: '#ffffff', border: '#c7d2fe', accent: '#6366f1' },
  sales:    { from: '#fff7ed', to: '#ffffff', border: '#fed7aa', accent: '#f59e0b' },
  visits:   { from: '#f5f3ff', to: '#ffffff', border: '#ddd6fe', accent: '#8b5cf6' },
  readers:  { from: '#fff1f2', to: '#ffffff', border: '#fecdd3', accent: '#f43f5e' },
};

function KpiCard({
  theme,
  label,
  icon,
  value,
  footer,
  mood = 'happy',
  index = 0,
}: {
  theme: KpiTheme;
  label: string;
  icon: ReactNode;
  value: ReactNode;
  footer?: ReactNode;
  mood?: MascotMood;
  index?: number;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        type: 'spring',
        stiffness: 420,
        damping: 20,
        mass: 0.85,
        delay: index * 0.07,
      }}
      whileHover={{
        y: -4,
        scale: 1.02,
        transition: { type: 'spring', stiffness: 500, damping: 18 },
      }}
      whileTap={{
        y: 2,
        scale: 0.98,
        transition: { type: 'spring', stiffness: 700, damping: 25 },
      }}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      className="relative overflow-hidden p-5 rounded-xl border-2 border-b-4 select-none cursor-pointer"
      style={{
        background: `linear-gradient(135deg, ${theme.from} 0%, ${theme.to} 85%)`,
        borderColor: theme.border,
        boxShadow: hovered
          ? `0 10px 22px -6px ${theme.accent}33`
          : '0 2px 6px rgba(15, 23, 42, 0.04)',
      }}
    >
      {/* Accent bar */}
      <span className="absolute left-0 top-0 h-full w-1" style={{ backgroundColor: theme.accent }} />
      {/* Soft decorative glow */}
      <motion.span
        animate={hovered ? { scale: 1.35, opacity: 0.32 } : { scale: 1, opacity: 0.2 }}
        transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full blur-2xl"
        style={{ backgroundColor: theme.accent }}
      />
      {/* Duolingo-style subtle sheen sweep on hover */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={hovered ? { x: '220%', opacity: [0, 0.55, 0] } : { x: '-120%', opacity: 0 }}
        transition={{ duration: 0.65, ease: 'easeInOut' }}
        className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/70 to-transparent"
      />

      <div className="relative flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">{label}</span>
        <motion.div
          initial={{ scale: 0.6, rotate: -12 }}
          animate={
            hovered
              ? { scale: [1, 1.18, 1.06], rotate: [0, -10, 10, -4, 0] }
              : { scale: 1, rotate: 0 }
          }
          transition={
            hovered
              ? { duration: 0.45, ease: 'easeInOut' }
              : { type: 'spring', stiffness: 450, damping: 16, delay: index * 0.07 + 0.1 }
          }
          className="w-8 h-8 rounded-lg bg-white text-[#1E90FF] ring-1 ring-[#1E90FF]/15 shadow-sm flex items-center justify-center"
        >
          {icon}
        </motion.div>
      </div>
      <div className="relative flex items-end justify-between gap-2">
        <div className="min-w-0">
          <motion.h3
            initial={{ opacity: 0, scale: 0.85, y: 6 }}
            animate={{ opacity: 1, scale: hovered ? 1.03 : 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 20, delay: index * 0.07 + 0.08 }}
            className="relative text-2xl font-bold text-black tracking-tight origin-left"
          >
            {value}
          </motion.h3>
          {footer && <div className="relative flex items-center gap-1.5 mt-1.5 text-xs">{footer}</div>}
        </div>
        <div className="flex-shrink-0 -mb-1 -mr-1">
          <DuoMascot mood={mood} hovered={hovered} size={46} />
        </div>
      </div>
    </motion.div>
  );
}

export interface AdminOverviewTabProps {
  derivedStats?: Record<string, any>;
  paymentSummary?: AdminPaymentsSummary | null;
  categories?: any[];
  books?: any[];
  trendViewMetric?: string;
  setTrendViewMetric?: (metric: string) => void;
}

export default function AdminOverviewTab({
  derivedStats = {},
  paymentSummary = null,
  trendViewMetric = 'totalWebsiteClicks',
  setTrendViewMetric
}: AdminOverviewTabProps) {
  const [selectedMonth, setSelectedMonth] = useState('all');
  const stats = derivedStats || {};
  const dailyTrends = stats.dailyTrends || [];
  const dailyActivity30 = (stats.dailyActivity30 && stats.dailyActivity30.length > 0)
    ? stats.dailyActivity30
    : dailyTrends;
  const weeklyTraffic = stats.weeklyTraffic || null;
  const monthlyRevenueReport = stats.monthlyRevenueReport || [];
  const monthlyBusinessProgress = stats.monthlyBusinessProgress || [];
  const availableMonths = stats.availableMonths || [];

  const recentTrends = useMemo(() => {
    if (!dailyActivity30 || dailyActivity30.length === 0) return [];
    return dailyActivity30.slice(-14);
  }, [dailyActivity30]);

  const filteredTopBooks = useMemo(() => {
    if (!monthlyRevenueReport || monthlyRevenueReport.length === 0) return [];
    return monthlyRevenueReport
      .map((book) => ({
        ...book,
        displayRevenue:
          selectedMonth === 'all'
            ? book.totalRevenue
            : book.monthlyData?.[selectedMonth]?.revenue || 0,
        displayUnits:
          selectedMonth === 'all'
            ? book.totalUnits
            : book.monthlyData?.[selectedMonth]?.units || 0,
      }))
      .filter((b) => b.displayRevenue > 0 || b.displayUnits > 0)
      .sort((a, b) => b.displayRevenue - a.displayRevenue)
      .slice(0, 10);
  }, [monthlyRevenueReport, selectedMonth]);

  const salesGrowth = stats.trends?.salesGrowthRate;
  const weeklyGrowth = weeklyTraffic?.growthRate;
  const currentWeekVisits = weeklyTraffic?.currentWeekVisits ?? stats.totalVisits ?? 0;
  const newUsersThisWeek = stats.trends?.comparison?.currentPeriod?.newUsers ?? 0;

  const mpesaRevenue = paymentSummary?.mpesa?.totalRevenue ?? 0;
  const mpesaCount = paymentSummary?.mpesa?.completedCount ?? 0;
  const paystackRevenue = paymentSummary?.paystack?.totalRevenue ?? 0;
  const paystackCount = paymentSummary?.paystack?.completedCount ?? 0;
  const combinedChannelRevenue = mpesaRevenue + paystackRevenue;
  const mpesaShare = combinedChannelRevenue > 0 ? Math.round((mpesaRevenue / combinedChannelRevenue) * 100) : 0;
  const paystackShare = combinedChannelRevenue > 0 ? Math.round((paystackRevenue / combinedChannelRevenue) * 100) : 0;

  // Derive Duolingo-style mascot mood from each KPI's live streak / growth trend
  const mpesaMood: MascotMood =
    salesGrowth !== undefined && salesGrowth < 0
      ? 'sad'
      : mpesaCount >= 10 || (salesGrowth !== undefined && salesGrowth >= 10)
      ? 'fire'
      : mpesaRevenue > 0
      ? 'happy'
      : 'idle';

  const paystackMood: MascotMood =
    paystackCount >= 5
      ? 'fire'
      : paystackRevenue > 0
      ? 'happy'
      : 'idle';

  const salesMood: MascotMood =
    salesGrowth !== undefined && salesGrowth < 0
      ? 'sad'
      : (salesGrowth !== undefined && salesGrowth >= 10) || (stats.sales || 0) >= 20
      ? 'fire'
      : (stats.sales || 0) > 0
      ? 'happy'
      : 'idle';

  const visitsMood: MascotMood =
    weeklyGrowth !== undefined && weeklyGrowth < 0
      ? 'sad'
      : weeklyGrowth !== undefined && weeklyGrowth >= 10
      ? 'fire'
      : currentWeekVisits > 0
      ? 'happy'
      : 'idle';

  const readersMood: MascotMood =
    newUsersThisWeek >= 5
      ? 'fire'
      : newUsersThisWeek > 0
      ? 'happy'
      : (stats.totalUsers || 0) > 0
      ? 'sad'
      : 'idle';

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* 1. Core Marketing KPIs — separated M-Pesa vs Paystack Revenue + Sales, Visits & Readers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          index={0}
          mood={mpesaMood}
          theme={KPI_THEMES.mpesa}
          label="M-Pesa Revenue"
          icon={<FiSmartphone className="w-4 h-4" />}
          value={formatPrice(mpesaRevenue)}
          footer={
            <>
              <span className="font-semibold text-[#16a34a]">
                {mpesaCount} paid
              </span>
              <span className="text-[#64748b]">· {mpesaShare}% share</span>
            </>
          }
        />

        <KpiCard
          index={1}
          mood={paystackMood}
          theme={KPI_THEMES.paystack}
          label="Paystack Revenue"
          icon={<FiCreditCard className="w-4 h-4" />}
          value={formatPrice(paystackRevenue)}
          footer={
            <>
              <span className="font-semibold text-indigo-600">
                {paystackCount} paid
              </span>
              <span className="text-[#64748b]">· {paystackShare}% share</span>
            </>
          }
        />

        <KpiCard
          index={2}
          mood={salesMood}
          theme={KPI_THEMES.sales}
          label="Total Sales"
          icon={<FiShoppingBag className="w-4 h-4" />}
          value={stats.sales || 0}
          footer={<span className="text-[#64748b]">Completed orders</span>}
        />

        <KpiCard
          index={3}
          mood={visitsMood}
          theme={KPI_THEMES.visits}
          label="Weekly Visits"
          icon={<FiActivity className="w-4 h-4" />}
          value={currentWeekVisits.toLocaleString()}
          footer={
            <>
              <span className={`font-semibold flex items-center ${weeklyGrowth !== undefined && weeklyGrowth < 0 ? 'text-[#dc2626]' : 'text-[#16a34a]'}`}>
                <FiTrendingUp className="w-3.5 h-3.5 mr-0.5" />
                {weeklyGrowth !== undefined
                  ? `${weeklyGrowth >= 0 ? '+' : ''}${weeklyGrowth}%`
                  : 'Weekly'}
              </span>
              <span className="text-[#64748b]">audience reach</span>
            </>
          }
        />

        <KpiCard
          index={4}
          mood={readersMood}
          theme={KPI_THEMES.readers}
          label="Registered Readers"
          icon={<FiUsers className="w-4 h-4" />}
          value={stats.totalUsers || 0}
          footer={
            <>
              <span className="text-[#16a34a] font-semibold">
                +{newUsersThisWeek} new
              </span>
              <span className="text-[#64748b]">this week</span>
            </>
          }
        />
      </div>

      {/* 2. Trend Chart */}
      <DynamicTrendChart
        dailyTrends={recentTrends}
        metric={trendViewMetric}
        setMetric={setTrendViewMetric}
      />

      {/* 3. Top Marketing Highlights: Most Clicked & Top Seller */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 bg-white border border-slate-200 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-black uppercase tracking-wider">
              Most Clicked eBook
            </span>
            <span className="text-xs font-bold text-[#1E90FF] bg-[#1E90FF]/10 px-2.5 py-1 rounded-md flex items-center gap-1.5 border border-[#1E90FF]/20">
              <FiMousePointer className="w-3.5 h-3.5 text-[#1E90FF]" /> Top Interest
            </span>
          </div>

          {stats.mostClicked ? (
            <div className="flex gap-4 items-center mt-2">
              <div className="w-16 h-22 rounded-md overflow-hidden bg-slate-100 flex-shrink-0 border border-slate-200">
                {stats.mostClicked.coverImage ? (
                  <img
                    src={resolveCoverUrl(stats.mostClicked.coverImage)}
                    alt={stats.mostClicked.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#1E90FF]">
                    <FiBook className="w-5 h-5" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[11px] font-bold text-[#1E90FF] uppercase tracking-wider block">
                  {stats.mostClicked.category}
                </span>
                <h4 className="text-base font-bold text-black truncate">
                  {stats.mostClicked.title}
                </h4>
                <p className="text-xs text-[#64748b] truncate mb-2">
                  by {stats.mostClicked.author}
                </p>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-[#1E90FF]/10 text-[#1E90FF] border border-[#1E90FF]/20">
                    {stats.mostClicked.clicks || 0} Clicks
                  </span>
                  <span className="text-xs font-bold text-black">
                    {formatPrice(stats.mostClicked.price)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p className="py-6 text-center text-[#64748b] text-xs">
              No click activity tracked yet.
            </p>
          )}
        </Card>

        <Card className="p-5 bg-white border border-slate-200 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-black uppercase tracking-wider">
              Top Selling eBook
            </span>
            <span className="text-xs font-bold text-[#16a34a] bg-[#16a34a]/10 px-2.5 py-1 rounded-md border border-[#16a34a]/20">
              Best Performer
            </span>
          </div>

          {stats.mostPurchased ? (
            <div className="flex gap-4 items-center mt-2">
              <div className="w-16 h-22 rounded-md overflow-hidden bg-slate-100 flex-shrink-0 border border-slate-200">
                {stats.mostPurchased.coverImage ? (
                  <img
                    src={resolveCoverUrl(stats.mostPurchased.coverImage)}
                    alt={stats.mostPurchased.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#1E90FF]">
                    <FiBook className="w-5 h-5" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[11px] font-bold text-[#1E90FF] uppercase tracking-wider block">
                  {stats.mostPurchased.category}
                </span>
                <h4 className="text-base font-bold text-black truncate">
                  {stats.mostPurchased.title}
                </h4>
                <p className="text-xs text-[#64748b] truncate mb-2">
                  by {stats.mostPurchased.author}
                </p>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-[#16a34a]/10 text-[#16a34a] border border-[#16a34a]/20">
                    {stats.mostPurchased.salesCount || 0} Sold
                  </span>
                  <span className="text-xs font-bold text-black">
                    {formatPrice(stats.mostPurchased.price)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p className="py-6 text-center text-[#64748b] text-xs">
              No completed orders yet.
            </p>
          )}
        </Card>
      </div>

      {/* 4. Simple Monthly Revenue */}
      <Card className="bg-white border border-slate-200 rounded-lg shadow-none overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-black flex items-center gap-2">
              <FiDollarSign className="w-4 h-4 text-[#1E90FF]" />
              Monthly Revenue
            </h3>
            <p className="text-xs text-[#64748b] mt-0.5">
              Revenue summary and top-selling titles
            </p>
          </div>

          {availableMonths.length > 0 && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="text-xs font-semibold px-3 py-1.5 rounded-md border border-slate-200 bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20"
            >
              <option value="all">All Months</option>
              {availableMonths.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Simple Monthly Totals Strip */}
        {monthlyBusinessProgress.length > 0 && (
          <div className="p-4 bg-white border-b border-slate-200 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {monthlyBusinessProgress.slice(0, 6).map((p) => (
              <button
                key={p.monthKey}
                type="button"
                onClick={() => setSelectedMonth(selectedMonth === p.monthKey ? 'all' : p.monthKey)}
                className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                  selectedMonth === p.monthKey
                    ? 'bg-[#1E90FF]/10 border-[#1E90FF]'
                    : 'bg-white border-slate-200 hover:border-[#1E90FF]/50'
                }`}
              >
                <p className="text-[11px] font-semibold text-[#64748b] uppercase">{p.label}</p>
                <p className="text-sm font-bold text-black mt-0.5">
                  {formatPrice(p.totalRevenue)}
                </p>
                <p className="text-[11px] text-[#64748b]">
                  {p.totalUnits} {p.totalUnits === 1 ? 'sale' : 'sales'}
                </p>
              </button>
            ))}
          </div>
        )}

        {/* Simple Top Books Table */}
        {filteredTopBooks.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-white border-b border-slate-200 text-[#64748b] font-semibold uppercase text-[11px]">
                  <th className="py-2.5 px-4 w-12 text-center">#</th>
                  <th className="py-2.5 px-4">eBook</th>
                  <th className="py-2.5 px-4 text-center">Units Sold</th>
                  <th className="py-2.5 px-4 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredTopBooks.map((b, idx) => (
                  <tr key={b.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-2.5 px-4 text-center font-bold text-[#64748b]">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-black truncate max-w-xs">{b.title}</p>
                      <p className="text-[11px] text-[#64748b] truncate">{b.author}</p>
                    </td>
                    <td className="py-2.5 px-4 text-center font-semibold text-black">
                      {b.displayUnits}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-[#16a34a]">
                      {formatPrice(b.displayRevenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-8 text-center text-[#64748b] text-xs">
            No completed sales orders yet.
          </div>
        )}
      </Card>
    </div>
  );
}
