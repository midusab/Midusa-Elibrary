import { useState, useMemo } from 'react';
import {
  FiDollarSign,
  FiShoppingBag,
  FiActivity,
  FiUsers,
  FiBook,
  FiTrendingUp,
  FiArrowUpRight,
  FiMousePointer,
  FiLayers,
  FiFilter,
  FiCalendar,
  FiClock,
  FiCheckCircle,
  FiDownload
} from 'react-icons/fi';
import Card from '../ui/Card';
import DynamicTrendChart from './charts/DynamicTrendChart';
import { formatPrice } from '../../utils/currency';
import { resolveCoverUrl } from '../../utils/imageUrl';

export default function AdminOverviewTab({
  derivedStats = {},
  categories = [],
  books = [],
  trendViewMetric = 'totalWebsiteClicks',
  setTrendViewMetric
}) {
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [daysWindow, setDaysWindow] = useState(7);
  const stats = derivedStats || {};
  const dailyTrends = stats.dailyTrends || [];
  const dailyActivity30 = (stats.dailyActivity30 && stats.dailyActivity30.length > 0)
    ? stats.dailyActivity30
    : dailyTrends;
  const todayStats = stats.todayStats || dailyActivity30[dailyActivity30.length - 1] || null;
  const categoryStats = stats.categoryStats || [];
  const weeklyTraffic = stats.weeklyTraffic || null;
  const monthlyReport = stats.monthlyTrafficReport || null;
  const monthlyRevenueReport = stats.monthlyRevenueReport || [];
  const monthlyBusinessProgress = stats.monthlyBusinessProgress || [];
  const availableMonths = stats.availableMonths || [];

  const selectedDailyTrends = useMemo(() => {
    if (!dailyActivity30 || dailyActivity30.length === 0) return [];
    return dailyActivity30.slice(-daysWindow);
  }, [dailyActivity30, daysWindow]);

  const dailyClickSummary = useMemo(() => {
    const totalVisits = selectedDailyTrends.reduce((sum, d) => sum + (d.visits || 0), 0);
    const totalBookClicks = selectedDailyTrends.reduce((sum, d) => sum + (d.bookClicks ?? d.clicks ?? 0), 0);
    const totalWebsiteClicks = selectedDailyTrends.reduce(
      (sum, d) => sum + (d.totalWebsiteClicks ?? ((d.visits || 0) + (d.clicks || 0))),
      0
    );
    const avgDailyClicks = selectedDailyTrends.length > 0
      ? Math.round(totalWebsiteClicks / selectedDailyTrends.length)
      : 0;
    const peakDay = selectedDailyTrends.reduce((best, d) => {
      const val = d.totalWebsiteClicks ?? ((d.visits || 0) + (d.clicks || 0));
      const bestVal = best ? (best.totalWebsiteClicks ?? ((best.visits || 0) + (best.clicks || 0))) : -1;
      return val >= bestVal ? d : best;
    }, null);

    return { totalVisits, totalBookClicks, totalWebsiteClicks, avgDailyClicks, peakDay };
  }, [selectedDailyTrends]);

  const handleExportDailyClicksCsv = () => {
    if (selectedDailyTrends.length === 0) return;
    const headers = [
      'Date',
      'Label',
      'Website Visits (Page Clicks)',
      'Unique Visitors',
      'Book Clicks',
      'Total Website Clicks',
      'Settled Orders',
      'Revenue (KSh)'
    ];
    const rows = [...selectedDailyTrends].reverse().map((d) => [
      d.date || '',
      `"${(d.label || '').replace(/"/g, '""')}"`,
      d.visits || 0,
      d.uniqueVisitors || 0,
      d.bookClicks ?? d.clicks ?? 0,
      d.totalWebsiteClicks ?? ((d.visits || 0) + (d.clicks || 0)),
      d.sales || 0,
      d.revenue || 0
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `website-clicks-per-day-${daysWindow}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Normalize categories breakdown
  const categoryBreakdown = (categories || []).map((cat) => {
    const matchedStat = categoryStats.find((c) => c.name === cat.name);
    const catBooks = (books || []).filter((b) => b.category === cat.name);
    return {
      name: cat.name,
      bookCount: catBooks.length,
      salesCount: matchedStat?.totalSales || 0,
      revenue: matchedStat?.revenue || 0
    };
  });

  const totalCatalogBooks = books?.length || 1;

  // Funnel calculations
  const visits = stats.totalVisits || 0;
  const clicks = stats.totalClicks || (books || []).reduce((sum, b) => sum + (b.clicks || 0), 0);
  const sales = stats.sales || 0;
  const visitToClickRate = visits > 0 ? Math.min(100, Math.round((clicks / visits) * 100)) : (clicks > 0 ? 100 : 0);
  const clickToSaleRate = clicks > 0 ? Math.min(100, Math.round((sales / clicks) * 100)) : (sales > 0 ? 100 : 0);
  const overallConversion = stats.overallConversionRate || (visits > 0 ? Number(((sales / visits) * 100).toFixed(1)) : 0);

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* ========================================================= */}
      {/* 1. KPI Metrics Grid (6 cards)                             */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Total Revenue
            </span>
            <div className="w-8 h-8 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <FiDollarSign className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {formatPrice(derivedStats.revenue)}
          </h3>
          <div className="flex items-center gap-1.5 mt-1.5 text-xs">
            <span className="text-emerald-600 font-semibold flex items-center">
              <FiArrowUpRight className="w-3.5 h-3.5 mr-0.5" />
              {derivedStats.trends?.salesGrowthRate
                ? `${derivedStats.trends.salesGrowthRate >= 0 ? '+' : ''}${derivedStats.trends.salesGrowthRate}%`
                : 'Live'}
            </span>
            <span className="text-slate-400">settled sales</span>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Total Sales
            </span>
            <div className="w-8 h-8 rounded-md bg-blue-50 text-[#1E90FF] flex items-center justify-center">
              <FiShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {derivedStats.sales}
          </h3>
          <p className="text-xs text-slate-400 mt-1.5">Completed orders</p>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Weekly Visits
            </span>
            <div className="w-8 h-8 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FiActivity className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {(weeklyTraffic?.currentWeekVisits ?? derivedStats.totalVisits).toLocaleString()}
          </h3>
          <div className="flex items-center justify-between mt-1.5 text-xs">
            <span className="text-indigo-600 font-semibold flex items-center">
              <FiTrendingUp className="w-3.5 h-3.5 mr-0.5" />
              {weeklyTraffic?.growthRate !== undefined
                ? `${weeklyTraffic.growthRate >= 0 ? '+' : ''}${weeklyTraffic.growthRate}%`
                : 'Weekly'}
            </span>
            <span className="text-slate-400">
              Resets in {weeklyTraffic?.daysRemainingInCycle ?? 7}d
            </span>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Registered Readers
            </span>
            <div className="w-8 h-8 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center">
              <FiUsers className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {derivedStats.totalUsers}
          </h3>
          <div className="flex items-center gap-1.5 mt-1.5 text-xs">
            <span className="text-amber-600 font-semibold">
              +{derivedStats.trends?.comparison?.currentPeriod?.newUsers ?? 0} new
            </span>
            <span className="text-slate-400">this week</span>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Today&apos;s Clicks
            </span>
            <div className="w-8 h-8 rounded-md bg-rose-50 text-[#F40009] flex items-center justify-center">
              <FiMousePointer className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {(todayStats?.totalWebsiteClicks ?? ((todayStats?.visits || 0) + (todayStats?.clicks || 0))).toLocaleString()}
          </h3>
          <div className="flex items-center justify-between mt-1.5 text-xs">
            <span className="text-slate-500 truncate">
              {todayStats?.visits ?? 0} visits · {todayStats?.bookClicks ?? todayStats?.clicks ?? 0} books
            </span>
            {todayStats?.growthRate !== undefined && (
              <span className={`font-semibold ml-1 flex-shrink-0 ${todayStats.growthRate >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {todayStats.growthRate >= 0 ? '+' : ''}{todayStats.growthRate}%
              </span>
            )}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Catalogue Titles
            </span>
            <div className="w-8 h-8 rounded-md bg-purple-50 text-purple-600 flex items-center justify-center">
              <FiBook className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {derivedStats.totalBooks}
          </h3>
          <p className="text-xs text-slate-400 mt-1.5">Across {categories.length} categories</p>
        </Card>
      </div>

      {/* ========================================================= */}
      {/* 2. STATIC PERFORMANCE & AUDIENCE CONVERSION MATRICES     */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Share & Inventory Overview */}
        <Card className="p-5 sm:p-6 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <FiLayers className="w-3.5 h-3.5 text-[#1E90FF]" />
                Category Inventory & Share
              </span>
              <h3 className="text-base font-bold text-slate-900 mt-0.5">
                Catalog Distribution
              </h3>
            </div>
            <span className="text-xs font-semibold text-slate-500 bg-slate-50 px-2.5 py-1 rounded border border-slate-200/60">
              {categories.length} Topics
            </span>
          </div>

          <div className="space-y-3.5">
            {categoryBreakdown.map((cat, idx) => {
              const pct = Math.round((cat.bookCount / totalCatalogBooks) * 100) || 0;
              return (
                <div key={idx} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{cat.name}</span>
                    <span className="text-slate-500">
                      <strong>{cat.bookCount}</strong> books ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#1E90FF] rounded"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Reader Conversion & Acquisition Funnel */}
        <Card className="p-5 sm:p-6 bg-white border border-slate-200/90 rounded-lg shadow-none">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <FiFilter className="w-3.5 h-3.5 text-[#1E90FF]" />
                Audience Conversion
              </span>
              <h3 className="text-base font-bold text-slate-900 mt-0.5">
                Engagement Pipeline
              </h3>
            </div>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
              {overallConversion}% Overall
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200/70 flex items-center justify-between">
              <div>
                <p className="font-semibold text-slate-700">1. Platform Visitors</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Total registered traffic sessions</p>
              </div>
              <span className="text-base font-bold text-slate-900 font-mono">
                {visits.toLocaleString()}
              </span>
            </div>

            <div className="p-3 rounded-md bg-blue-50/50 border border-blue-200/60 flex items-center justify-between">
              <div>
                <p className="font-semibold text-blue-900">2. Book Clicks & Details Views</p>
                <p className="text-[11px] text-blue-600 mt-0.5">{visitToClickRate}% view-through rate</p>
              </div>
              <span className="text-base font-bold text-[#1E90FF] font-mono">
                {clicks.toLocaleString()}
              </span>
            </div>

            <div className="p-3 rounded-md bg-emerald-50/50 border border-emerald-200/60 flex items-center justify-between">
              <div>
                <p className="font-semibold text-emerald-950">3. Settled Book Purchases</p>
                <p className="text-[11px] text-emerald-700 mt-0.5">{clickToSaleRate}% click-to-purchase</p>
              </div>
              <span className="text-base font-bold text-emerald-700 font-mono">
                {sales.toLocaleString()}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* ========================================================= */}
      {/* 2b. MONTHLY TRAFFIC REPORT & WEEKLY MEASUREMENT CYCLES    */}
      {/* ========================================================= */}
      <Card className="p-5 sm:p-6 bg-white border border-slate-200/90 rounded-lg shadow-none">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-2 mb-4">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <FiCalendar className="w-3.5 h-3.5 text-[#1E90FF]" />
              Website Traffic Analytics
            </span>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              Monthly Website Traffic Report ({monthlyReport?.monthName || 'Current Month'})
            </h3>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 flex items-center gap-1.5">
              <FiClock className="w-3.5 h-3.5" />
              Weekly Cycle: Resets in {weeklyTraffic?.daysRemainingInCycle ?? 7} days
            </span>
          </div>
        </div>

        {/* Traffic KPI Highlights */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mb-5">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
              {monthlyReport?.monthName || 'This Month'} Total
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-slate-900 font-mono">
                {(monthlyReport?.currentMonthVisits ?? derivedStats.totalVisits).toLocaleString()}
              </span>
              <span className="text-xs text-slate-400">visits</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Aggregated across all weekly cycles
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
              {monthlyReport?.previousMonthName || 'Previous Month'}
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-slate-900 font-mono">
                {(monthlyReport?.previousMonthVisits ?? 0).toLocaleString()}
              </span>
              <span className="text-xs text-slate-400">visits</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Full prior calendar month
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
              Month-over-Month Growth
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className={`text-2xl font-bold font-mono ${
                (monthlyReport?.growthRate || 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'
              }`}>
                {(monthlyReport?.growthRate || 0) >= 0 ? '+' : ''}{monthlyReport?.growthRate ?? 0}%
              </span>
              <span className="text-xs text-slate-400">vs last month</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Platform visitor retention velocity
            </p>
          </div>
        </div>

        {/* Weekly Measurement Breakdown Table */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium px-1">
            <span>Weekly Measurement Cycles</span>
            <span>Recorded &amp; Reset Status</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(monthlyReport?.weeks || [
              { weekNumber: 1, label: 'Week 1', dateRange: '1st–7th', visits: 0, status: 'recorded', statusLabel: 'Recorded & Archived' },
              { weekNumber: 2, label: 'Week 2', dateRange: '8th–14th', visits: 0, status: 'recorded', statusLabel: 'Recorded & Archived' },
              { weekNumber: 3, label: 'Week 3', dateRange: '15th–21st', visits: 0, status: 'recorded', statusLabel: 'Recorded & Archived' },
              { weekNumber: 4, label: 'Week 4+', dateRange: '22nd–End', visits: derivedStats.totalVisits, status: 'active', statusLabel: 'Active Weekly Cycle' },
            ]).map((w) => {
              const isActive = w.status === 'active';
              const isRecorded = w.status === 'recorded';

              return (
                <div
                  key={w.weekNumber}
                  className={`p-3.5 rounded-xl border transition-all ${
                    isActive
                      ? 'border-[#1E90FF]/40 bg-blue-50/40 shadow-xs'
                      : isRecorded
                      ? 'border-slate-200/80 bg-white'
                      : 'border-slate-100 bg-slate-50/50 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-slate-900">
                      {w.label}
                    </span>
                    {isActive ? (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-100 text-[#1E90FF] animate-pulse">
                        Active Cycle
                      </span>
                    ) : isRecorded ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 flex items-center gap-1 border border-emerald-100">
                        <FiCheckCircle className="w-2.5 h-2.5" /> Recorded
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-400">
                        Upcoming
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-400 mb-2">{w.dateRange}</p>

                  <div className="flex items-baseline justify-between pt-1 border-t border-slate-100">
                    <span className="text-lg font-bold text-slate-900 font-mono">
                      {w.visits.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {isActive ? 'resets after 7d' : isRecorded ? 'data recorded' : 'scheduled'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-400">
          <span>Weekly visits are measured on 7-day expiration cycles. Once expired, data is recorded into the monthly report and resets for the following week.</span>
          <span className="font-semibold text-slate-600 flex-shrink-0">Automated Weekly Rollover</span>
        </div>
      </Card>

      {/* ========================================================= */}
      {/* 3. WEBSITE CLICKS PER DAY & INTERACTIVE TREND CHART       */}
      {/* ========================================================= */}
      <DynamicTrendChart
        dailyTrends={selectedDailyTrends}
        metric={trendViewMetric}
        setMetric={setTrendViewMetric}
      />

      <Card className="p-5 sm:p-6 bg-white border border-slate-200/90 rounded-lg shadow-none">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 border-b border-slate-100 gap-3 mb-4">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <FiMousePointer className="w-3.5 h-3.5 text-[#F40009]" />
              Daily Website Clicks Breakdown
            </span>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              Website Clicks &amp; Activity Per Day
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Track daily website page clicks, unique visitors, book clicks, and sales per day.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-md text-xs font-semibold">
              {[7, 14, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDaysWindow(d)}
                  className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                    daysWindow === d
                      ? 'bg-white text-slate-900 font-bold shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {d}D
                </button>
              ))}
            </div>

            {selectedDailyTrends.length > 0 && (
              <button
                type="button"
                onClick={handleExportDailyClicksCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                <FiDownload className="w-3.5 h-3.5 text-[#1E90FF]" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Period Clicks Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
          <div className="p-3 rounded-lg bg-rose-50/60 border border-rose-200/70">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 block">
              {daysWindow}-Day Total Clicks
            </span>
            <span className="text-lg font-extrabold text-slate-900 font-mono mt-0.5 block">
              {dailyClickSummary.totalWebsiteClicks.toLocaleString()}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-indigo-50/60 border border-indigo-200/70">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block">
              Website Page Visits
            </span>
            <span className="text-lg font-extrabold text-slate-900 font-mono mt-0.5 block">
              {dailyClickSummary.totalVisits.toLocaleString()}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-purple-50/60 border border-purple-200/70">
            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 block">
              eBook Clicks
            </span>
            <span className="text-lg font-extrabold text-slate-900 font-mono mt-0.5 block">
              {dailyClickSummary.totalBookClicks.toLocaleString()}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Daily Average · Peak
            </span>
            <span className="text-sm font-extrabold text-slate-900 font-mono mt-1 block truncate">
              {dailyClickSummary.avgDailyClicks}/day
              {dailyClickSummary.peakDay ? ` · ${dailyClickSummary.peakDay.label?.split(',')[0]}` : ''}
            </span>
          </div>
        </div>

        {selectedDailyTrends.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3 text-center">Page Visits</th>
                  <th className="py-2.5 px-3 text-center">Unique Visitors</th>
                  <th className="py-2.5 px-3 text-center">Book Clicks</th>
                  <th className="py-2.5 px-3 text-center">Total Clicks</th>
                  <th className="py-2.5 px-3">Top Clicked Pages</th>
                  <th className="py-2.5 px-3 text-center">Orders</th>
                  <th className="py-2.5 px-3 text-right">Revenue (KSh)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...selectedDailyTrends].reverse().map((d, idx) => {
                  const bookClicksCount = d.bookClicks ?? d.clicks ?? 0;
                  const totalDayClicks = d.totalWebsiteClicks ?? ((d.visits || 0) + bookClicksCount);
                  const isToday = idx === 0;

                  return (
                    <tr key={d.date || idx} className={`hover:bg-slate-50/60 transition-colors ${isToday ? 'bg-blue-50/25' : ''}`}>
                      <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span>{d.label || d.date || `Day ${idx + 1}`}</span>
                          {isToday && (
                            <span className="px-1.5 py-0.5 rounded bg-[#1E90FF] text-white text-[9px] font-bold uppercase tracking-wider">
                              Today
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono block">{d.date}</span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-semibold text-indigo-700 font-mono">
                        {(d.visits || 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-center text-slate-600 font-mono">
                        {(d.uniqueVisitors || 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-center font-semibold text-purple-700 font-mono">
                        {bookClicksCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-[#F40009] font-bold font-mono border border-rose-100">
                          {totalDayClicks.toLocaleString()}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        {Array.isArray(d.topPages) && d.topPages.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {d.topPages.map((p, pIdx) => (
                              <span
                                key={pIdx}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono"
                              >
                                {p.path} ({p.count})
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-slate-900">
                        {d.sales || 0}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">
                        {formatPrice(d.revenue || 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-8 text-center text-xs text-slate-400">
            No daily activity logs recorded yet. Records populate automatically as visitors browse and checkouts complete.
          </div>
        )}
      </Card>

      {/* ========================================================= */}
      {/* 4. HERO HIGHLIGHTS: WHICH BOOK IS CLICKED MOST & TOP SELLER */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Highlight 1: WHICH BOOK IS CLICKED MOST */}
        <Card className="p-5 sm:p-6 bg-white border border-slate-200/90 rounded-lg shadow-none flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Most Clicked eBook
              </span>
              <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md flex items-center gap-1.5 border border-blue-100">
                <FiMousePointer className="w-3.5 h-3.5 text-[#1E90FF]" /> #1 Most Viewed
              </span>
            </div>

            {derivedStats.mostClicked ? (
              <div className="flex gap-4 items-center mt-3">
                <div className="w-18 h-24 rounded-md overflow-hidden bg-slate-100 flex-shrink-0 border border-slate-200 relative group">
                  {derivedStats.mostClicked.coverImage ? (
                    <img
                      src={resolveCoverUrl(derivedStats.mostClicked.coverImage)}
                      alt={derivedStats.mostClicked.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                      <FiBook className="w-6 h-6" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[11px] font-bold text-[#1E90FF] uppercase tracking-wider block mb-0.5">
                    {derivedStats.mostClicked.category}
                  </span>
                  <h4 className="text-base font-bold text-slate-900 truncate">
                    {derivedStats.mostClicked.title}
                  </h4>
                  <p className="text-xs text-slate-500 truncate mb-2">
                    by {derivedStats.mostClicked.author}
                  </p>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-blue-50 text-[#1E90FF] border border-blue-100">
                      {derivedStats.mostClicked.clicks || 0} Total Clicks
                    </span>
                    <span className="text-xs font-bold text-slate-900">
                      {formatPrice(derivedStats.mostClicked.price)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-slate-400 text-xs">
                No click activity tracked yet. Clicks are logged live as readers explore eBooks.
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Live reader curiosity index</span>
            <span className="font-semibold text-slate-700">Top of Catalog</span>
          </div>
        </Card>

        {/* Highlight 2: TOP REVENUE / BEST SELLING BOOK */}
        <Card className="p-5 sm:p-6 bg-white border border-slate-200/90 rounded-lg shadow-none flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Top Selling eBook
              </span>
              <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-md flex items-center gap-1.5 border border-amber-200">
                Highest Sales Volume
              </span>
            </div>

            {derivedStats.mostPurchased ? (
              <div className="flex gap-4 items-center mt-3">
                <div className="w-18 h-24 rounded-md overflow-hidden bg-slate-100 flex-shrink-0 border border-slate-200 relative group">
                  {derivedStats.mostPurchased.coverImage ? (
                    <img
                      src={resolveCoverUrl(derivedStats.mostPurchased.coverImage)}
                      alt={derivedStats.mostPurchased.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                      <FiBook className="w-6 h-6" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[11px] font-bold text-amber-600 uppercase tracking-wider block mb-0.5">
                    {derivedStats.mostPurchased.category}
                  </span>
                  <h4 className="text-base font-bold text-slate-900 truncate">
                    {derivedStats.mostPurchased.title}
                  </h4>
                  <p className="text-xs text-slate-500 truncate mb-2">
                    by {derivedStats.mostPurchased.author}
                  </p>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-100">
                      {derivedStats.mostPurchased.salesCount || 0} Units Purchased
                    </span>
                    <span className="text-xs font-bold text-slate-900">
                      {formatPrice(derivedStats.mostPurchased.price)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-slate-400 text-xs">
                No orders completed yet. Top seller will be determined directly from settled checkout transactions.
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Based on completed checkouts</span>
            <span className="font-semibold text-emerald-600">Primary Revenue Generator</span>
          </div>
        </Card>
      </div>

      {/* ========================================================= */}
      {/* 4.5 MONTHLY REVENUE & BEST SELLER ANALYSIS */}
      {/* ========================================================= */}
      <Card className="bg-white border border-slate-200/90 rounded-lg shadow-none overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <FiDollarSign className="w-4 h-4 text-emerald-600" />
              Monthly Revenue & Best-Selling Books Analysis
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Track business progress over time and see which books generate the highest sales revenue per month.
            </p>
          </div>
          {availableMonths.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Filter Month:</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="text-xs font-bold px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="all">All Time (Cumulative)</option>
                {availableMonths.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Monthly Business Progress Overview Cards */}
        {monthlyBusinessProgress.length > 0 && (
          <div className="p-5 bg-slate-50/60 border-b border-slate-100">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3 flex items-center gap-1.5">
              <FiTrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              Monthly Business Progress
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {monthlyBusinessProgress.map((p) => (
                <div
                  key={p.monthKey}
                  className={`p-3 rounded-lg border transition-all cursor-pointer ${
                    selectedMonth === p.monthKey
                      ? 'bg-emerald-50 border-emerald-300 shadow-sm'
                      : 'bg-white border-slate-200/80 hover:border-slate-300'
                  }`}
                  onClick={() => setSelectedMonth(selectedMonth === p.monthKey ? 'all' : p.monthKey)}
                  role="button"
                  tabIndex={0}
                >
                  <p className="text-[11px] font-bold text-slate-500 uppercase">{p.label}</p>
                  <p className="text-base font-extrabold text-slate-900 mt-1">
                    {formatPrice(p.totalRevenue)}
                  </p>
                  <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
                    {p.totalUnits} {p.totalUnits === 1 ? 'sale' : 'sales'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Best Selling Books Table for the Selected Period */}
        {monthlyRevenueReport && monthlyRevenueReport.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4 w-12 text-center">Rank</th>
                  <th className="py-3 px-4">eBook Title & Author</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-center">
                    {selectedMonth === 'all' ? 'Total Units Sold' : 'Units Sold in Month'}
                  </th>
                  <th className="py-3 px-4 text-right">
                    {selectedMonth === 'all' ? 'Total Revenue' : 'Revenue in Month'}
                  </th>
                  <th className="py-3 px-4 text-right">Progress / Contribution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyRevenueReport
                  .map((book) => {
                    const rev =
                      selectedMonth === 'all'
                        ? book.totalRevenue
                        : book.monthlyData?.[selectedMonth]?.revenue || 0;
                    const units =
                      selectedMonth === 'all'
                        ? book.totalUnits
                        : book.monthlyData?.[selectedMonth]?.units || 0;
                    return { ...book, displayRevenue: rev, displayUnits: units };
                  })
                  .filter((b) => b.displayRevenue > 0 || b.displayUnits > 0)
                  .sort((a, b) => b.displayRevenue - a.displayRevenue)
                  .map((b, idx) => {
                    const maxRev =
                      selectedMonth === 'all'
                        ? monthlyRevenueReport[0]?.totalRevenue || 1
                        : Math.max(
                            1,
                            ...monthlyRevenueReport.map(
                              (x) => x.monthlyData?.[selectedMonth]?.revenue || 0
                            )
                          );
                    const pct = Math.min(100, Math.round((b.displayRevenue / maxRev) * 100));

                    return (
                      <tr key={b.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-3 px-4 text-center font-bold">
                          {idx === 0 ? (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-100 text-amber-700 font-extrabold text-[11px]">
                              1
                            </span>
                          ) : idx === 1 ? (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-200 text-slate-700 font-extrabold text-[11px]">
                              2
                            </span>
                          ) : idx === 2 ? (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-orange-100 text-orange-700 font-extrabold text-[11px]">
                              3
                            </span>
                          ) : (
                            <span className="text-slate-400 font-semibold">{idx + 1}</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-12 rounded bg-slate-100 overflow-hidden flex-shrink-0 border border-slate-200">
                              {b.coverImage ? (
                                <img
                                  src={resolveCoverUrl(b.coverImage)}
                                  alt={b.title}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-400">
                                  <FiBook className="w-4 h-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 max-w-xs">
                              <p className="font-bold text-slate-900 truncate">{b.title}</p>
                              <p className="text-[11px] text-slate-500 truncate">by {b.author}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium">
                            {b.category}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center font-extrabold text-slate-900">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-100">
                            {b.displayUnits} {b.displayUnits === 1 ? 'copy' : 'copies'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-extrabold text-slate-900 text-sm">
                          {formatPrice(b.displayRevenue)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <div className="w-20 h-1.5 rounded-sm bg-slate-100 overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 rounded-sm"
                                style={{ width: `${Math.max(5, pct)}%` }}
                              />
                            </div>
                            <span className="font-bold text-xs text-slate-600 w-8 text-right">
                              {pct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-10 text-center text-slate-400 text-xs">
            No completed sales orders yet to generate monthly revenue reports.
          </div>
        )}
      </Card>

      {/* ========================================================= */}
      {/* 5. DETAILED RANKING TABLE: eBook Click & Interest Rankings */}
      {/* ========================================================= */}
      <Card className="bg-white border border-slate-200/90 rounded-lg shadow-none overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <FiMousePointer className="w-4 h-4 text-[#1E90FF]" />
              eBook Click & Reader Interest Rankings
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Which books receive the highest reader views, clicks, and conversion to purchases.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 bg-slate-50 px-3 py-1 rounded-md border border-slate-200/60">
            Top {derivedStats.topClickedBooks?.length || 0} titles ranked
          </span>
        </div>

        {derivedStats.topClickedBooks && derivedStats.topClickedBooks.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px] tracking-wider">
                <tr>
                  <th className="py-3 px-4 w-12 text-center">Rank</th>
                  <th className="py-3 px-4">eBook Title</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4 text-center">Total Clicks</th>
                  <th className="py-3 px-4 text-center">Units Sold</th>
                  <th className="py-3 px-4 text-right">Click-to-Sale Conversion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {derivedStats.topClickedBooks.map((b, idx) => {
                  const clicksCount = b.clicks || 0;
                  const salesCount = b.salesCount || 0;
                  const conv = b.conversionRate || (clicksCount > 0 ? Math.round((salesCount / clicksCount) * 100) : 0);

                  return (
                    <tr key={b.id || idx} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-bold ${
                            idx === 0
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : idx === 1
                              ? 'bg-slate-200 text-slate-700'
                              : idx === 2
                              ? 'bg-amber-50 text-amber-900'
                              : 'text-slate-400'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-11 rounded-md overflow-hidden bg-slate-100 flex-shrink-0 border border-slate-200">
                            {b.coverImage ? (
                              <img src={resolveCoverUrl(b.coverImage)} alt={b.title} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-400">
                                <FiBook className="w-4 h-4" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 max-w-xs">
                            <p className="font-bold text-slate-900 truncate">{b.title}</p>
                            <p className="text-[11px] text-slate-500 truncate">by {b.author}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium">
                          {b.category}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {formatPrice(b.price)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-blue-50 text-[#1E90FF] text-xs font-bold border border-blue-100">
                          <FiMousePointer className="w-3 h-3" />
                          {clicksCount} clicks
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-slate-800">
                        {salesCount}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <span className="font-bold text-xs text-slate-900">{conv}%</span>
                          <div className="w-16 h-1.5 rounded-sm bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-sm"
                              style={{ width: `${Math.min(100, Math.max(8, conv * 2))}%` }}
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-10 text-center text-slate-400 text-xs">
            No book click data available yet.
          </div>
        )}
      </Card>
    </div>
  );
}
