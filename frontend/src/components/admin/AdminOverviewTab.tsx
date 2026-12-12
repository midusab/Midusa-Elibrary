import { useState, useMemo } from 'react';
import {
  FiDollarSign,
  FiShoppingBag,
  FiActivity,
  FiUsers,
  FiBook,
  FiTrendingUp,
  FiArrowUpRight,
  FiMousePointer
} from 'react-icons/fi';
import Card from '../ui/Card';
import DynamicTrendChart from './charts/DynamicTrendChart';
import { formatPrice } from '../../utils/currency';
import { resolveCoverUrl } from '../../utils/imageUrl';

export interface AdminOverviewTabProps {
  derivedStats?: Record<string, any>;
  categories?: any[];
  books?: any[];
  trendViewMetric?: string;
  setTrendViewMetric?: (metric: string) => void;
}

export default function AdminOverviewTab({
  derivedStats = {},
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

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* 1. Core Marketing KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border border-slate-200 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-[#64748b] uppercase tracking-wider">
              Total Revenue
            </span>
            <div className="w-8 h-8 rounded-md bg-[#1E90FF]/10 text-[#1E90FF] flex items-center justify-center">
              <FiDollarSign className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-bold text-black tracking-tight">
            {formatPrice(stats.revenue)}
          </h3>
          <div className="flex items-center gap-1.5 mt-1.5 text-xs">
            <span className={`font-semibold flex items-center ${salesGrowth !== undefined && salesGrowth < 0 ? 'text-[#dc2626]' : 'text-[#16a34a]'}`}>
              <FiArrowUpRight className="w-3.5 h-3.5 mr-0.5" />
              {salesGrowth !== undefined
                ? `${salesGrowth >= 0 ? '+' : ''}${salesGrowth}%`
                : 'Live'}
            </span>
            <span className="text-[#64748b]">settled sales</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border border-slate-200 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-[#64748b] uppercase tracking-wider">
              Total Sales
            </span>
            <div className="w-8 h-8 rounded-md bg-[#1E90FF]/10 text-[#1E90FF] flex items-center justify-center">
              <FiShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-bold text-black tracking-tight">
            {stats.sales || 0}
          </h3>
          <p className="text-xs text-[#64748b] mt-1.5">Completed orders</p>
        </Card>

        <Card className="p-5 bg-white border border-slate-200 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-[#64748b] uppercase tracking-wider">
              Weekly Visits
            </span>
            <div className="w-8 h-8 rounded-md bg-[#1E90FF]/10 text-[#1E90FF] flex items-center justify-center">
              <FiActivity className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-bold text-black tracking-tight">
            {(weeklyTraffic?.currentWeekVisits ?? stats.totalVisits ?? 0).toLocaleString()}
          </h3>
          <div className="flex items-center gap-1.5 mt-1.5 text-xs">
            <span className={`font-semibold flex items-center ${weeklyGrowth !== undefined && weeklyGrowth < 0 ? 'text-[#dc2626]' : 'text-[#16a34a]'}`}>
              <FiTrendingUp className="w-3.5 h-3.5 mr-0.5" />
              {weeklyGrowth !== undefined
                ? `${weeklyGrowth >= 0 ? '+' : ''}${weeklyGrowth}%`
                : 'Weekly'}
            </span>
            <span className="text-[#64748b]">audience reach</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border border-slate-200 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-[#64748b] uppercase tracking-wider">
              Registered Readers
            </span>
            <div className="w-8 h-8 rounded-md bg-[#1E90FF]/10 text-[#1E90FF] flex items-center justify-center">
              <FiUsers className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-bold text-black tracking-tight">
            {stats.totalUsers || 0}
          </h3>
          <div className="flex items-center gap-1.5 mt-1.5 text-xs">
            <span className="text-[#16a34a] font-semibold">
              +{stats.trends?.comparison?.currentPeriod?.newUsers ?? 0} new
            </span>
            <span className="text-[#64748b]">this week</span>
          </div>
        </Card>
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
