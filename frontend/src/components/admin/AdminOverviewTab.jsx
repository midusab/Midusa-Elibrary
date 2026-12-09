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

export default function AdminOverviewTab({
  derivedStats = {},
  trendViewMetric = 'revenue',
  setTrendViewMetric
}) {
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

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* 1. Core Marketing KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Total Revenue
            </span>
            <div className="w-8 h-8 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <FiDollarSign className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-bold text-slate-900 tracking-tight">
            {formatPrice(stats.revenue)}
          </h3>
          <div className="flex items-center gap-1.5 mt-1.5 text-xs">
            <span className="text-emerald-600 font-semibold flex items-center">
              <FiArrowUpRight className="w-3.5 h-3.5 mr-0.5" />
              {stats.trends?.salesGrowthRate
                ? `${stats.trends.salesGrowthRate >= 0 ? '+' : ''}${stats.trends.salesGrowthRate}%`
                : 'Live'}
            </span>
            <span className="text-slate-400">settled sales</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Total Sales
            </span>
            <div className="w-8 h-8 rounded-md bg-blue-50 text-[#1E90FF] flex items-center justify-center">
              <FiShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-bold text-slate-900 tracking-tight">
            {stats.sales || 0}
          </h3>
          <p className="text-xs text-slate-400 mt-1.5">Completed orders</p>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Weekly Visits
            </span>
            <div className="w-8 h-8 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FiActivity className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-bold text-slate-900 tracking-tight">
            {(weeklyTraffic?.currentWeekVisits ?? stats.totalVisits ?? 0).toLocaleString()}
          </h3>
          <div className="flex items-center gap-1.5 mt-1.5 text-xs">
            <span className="text-indigo-600 font-semibold flex items-center">
              <FiTrendingUp className="w-3.5 h-3.5 mr-0.5" />
              {weeklyTraffic?.growthRate !== undefined
                ? `${weeklyTraffic.growthRate >= 0 ? '+' : ''}${weeklyTraffic.growthRate}%`
                : 'Weekly'}
            </span>
            <span className="text-slate-400">audience reach</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Registered Readers
            </span>
            <div className="w-8 h-8 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center">
              <FiUsers className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-bold text-slate-900 tracking-tight">
            {stats.totalUsers || 0}
          </h3>
          <div className="flex items-center gap-1.5 mt-1.5 text-xs">
            <span className="text-amber-600 font-semibold">
              +{stats.trends?.comparison?.currentPeriod?.newUsers ?? 0} new
            </span>
            <span className="text-slate-400">this week</span>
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
        <Card className="p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Most Clicked eBook
            </span>
            <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md flex items-center gap-1.5 border border-blue-100">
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
                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                    <FiBook className="w-5 h-5" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[11px] font-bold text-[#1E90FF] uppercase tracking-wider block">
                  {stats.mostClicked.category}
                </span>
                <h4 className="text-base font-bold text-slate-900 truncate">
                  {stats.mostClicked.title}
                </h4>
                <p className="text-xs text-slate-500 truncate mb-2">
                  by {stats.mostClicked.author}
                </p>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-blue-50 text-[#1E90FF] border border-blue-100">
                    {stats.mostClicked.clicks || 0} Clicks
                  </span>
                  <span className="text-xs font-bold text-slate-900">
                    {formatPrice(stats.mostClicked.price)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p className="py-6 text-center text-slate-400 text-xs">
              No click activity tracked yet.
            </p>
          )}
        </Card>

        <Card className="p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Top Selling eBook
            </span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-100">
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
                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                    <FiBook className="w-5 h-5" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[11px] font-bold text-amber-600 uppercase tracking-wider block">
                  {stats.mostPurchased.category}
                </span>
                <h4 className="text-base font-bold text-slate-900 truncate">
                  {stats.mostPurchased.title}
                </h4>
                <p className="text-xs text-slate-500 truncate mb-2">
                  by {stats.mostPurchased.author}
                </p>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-100">
                    {stats.mostPurchased.salesCount || 0} Sold
                  </span>
                  <span className="text-xs font-bold text-slate-900">
                    {formatPrice(stats.mostPurchased.price)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p className="py-6 text-center text-slate-400 text-xs">
              No completed orders yet.
            </p>
          )}
        </Card>
      </div>

      {/* 4. Simple Monthly Revenue */}
      <Card className="bg-white border border-slate-200/90 rounded-lg shadow-none overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <FiDollarSign className="w-4 h-4 text-emerald-600" />
              Monthly Revenue
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Revenue summary and top-selling titles
            </p>
          </div>

          {availableMonths.length > 0 && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="text-xs font-semibold px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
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
          <div className="p-4 bg-slate-50/60 border-b border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {monthlyBusinessProgress.slice(0, 6).map((p) => (
              <button
                key={p.monthKey}
                type="button"
                onClick={() => setSelectedMonth(selectedMonth === p.monthKey ? 'all' : p.monthKey)}
                className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                  selectedMonth === p.monthKey
                    ? 'bg-emerald-50 border-emerald-300'
                    : 'bg-white border-slate-200/80 hover:border-slate-300'
                }`}
              >
                <p className="text-[11px] font-semibold text-slate-500 uppercase">{p.label}</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">
                  {formatPrice(p.totalRevenue)}
                </p>
                <p className="text-[11px] text-slate-500">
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
                <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[11px]">
                  <th className="py-2.5 px-4 w-12 text-center">#</th>
                  <th className="py-2.5 px-4">eBook</th>
                  <th className="py-2.5 px-4 text-center">Units Sold</th>
                  <th className="py-2.5 px-4 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTopBooks.map((b, idx) => (
                  <tr key={b.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-2.5 px-4 text-center font-bold text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-slate-900 truncate max-w-xs">{b.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">{b.author}</p>
                    </td>
                    <td className="py-2.5 px-4 text-center font-semibold text-slate-700">
                      {b.displayUnits}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-emerald-700">
                      {formatPrice(b.displayRevenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-8 text-center text-slate-400 text-xs">
            No completed sales orders yet.
          </div>
        )}
      </Card>
    </div>
  );
}
