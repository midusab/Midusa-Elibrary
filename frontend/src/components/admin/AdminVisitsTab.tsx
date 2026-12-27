import { useState, useEffect, useCallback } from 'react';
import {
  FiGlobe,
  FiMapPin,
  FiSearch,
  FiRefreshCw,
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiTrendingUp
} from 'react-icons/fi';
import Card from '../ui/Card';
import { getAdminSiteVisits } from '../../services/api';

interface LocationPerformanceItem {
  rank: number;
  location: string;
  city: string;
  country: string;
  countryCode: string;
  visits: number;
  share: number;
  lastVisit: string | null;
}

interface LocationsSummary {
  totalVisits: number;
  activeLocations: number;
  activeCountries: number;
  topLocation: LocationPerformanceItem | null;
}

interface AdminVisitsTabProps {
  token?: string;
}

function formatRelativeTime(isoDate: string | null): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function AdminVisitsTab({ token }: AdminVisitsTabProps) {
  const [locations, setLocations] = useState<LocationPerformanceItem[]>([]);
  const [summary, setSummary] = useState<LocationsSummary>({
    totalVisits: 0,
    activeLocations: 0,
    activeCountries: 0,
    topLocation: null
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1
  });

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [daysFilter, setDaysFilter] = useState('30');
  const [page, setPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchLocations = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setIsLoading(true);
      else setIsRefreshing(true);
      setErrorMsg(null);

      try {
        const data = await getAdminSiteVisits(token, {
          page,
          limit: 25,
          search: debouncedSearch,
          days: daysFilter
        });
        setLocations(Array.isArray(data?.locations) ? data.locations : []);
        if (data?.pagination) setPagination(data.pagination);
        if (data?.summary) setSummary(data.summary);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Could not load location performance data.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [token, page, debouncedSearch, daysFilter]
  );

  useEffect(() => {
    fetchLocations(false);
  }, [fetchLocations]);

  const topLocation = summary.topLocation;
  const maxVisits = locations.length > 0 ? Math.max(...locations.map((l) => l.visits), 1) : 1;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Simple Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-2">
            Top Performing Location
          </span>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 truncate" title={topLocation?.location || 'No data'}>
              {topLocation ? topLocation.location : '—'}
            </h3>
            <div className="w-8 h-8 rounded-md bg-blue-50 text-[#1E90FF] flex items-center justify-center flex-shrink-0">
              <FiMapPin className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            {topLocation
              ? `${topLocation.visits.toLocaleString()} visits (${topLocation.share}% of traffic)`
              : 'Waiting for location data'}
          </p>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-2">
            Total Visits
          </span>
          <div className="flex items-center justify-between">
            <h3 className="text-2xl font-bold text-slate-900">{summary.totalVisits.toLocaleString()}</h3>
            <div className="w-8 h-8 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <FiTrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            {daysFilter === 'all' ? 'All recorded history' : `Last ${daysFilter} day${daysFilter === '1' ? '' : 's'}`}
          </p>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-2">
            Locations Reached
          </span>
          <div className="flex items-center justify-between">
            <h3 className="text-2xl font-bold text-slate-900">{summary.activeLocations.toLocaleString()}</h3>
            <div className="w-8 h-8 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center">
              <FiGlobe className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Across {summary.activeCountries.toLocaleString()} {summary.activeCountries === 1 ? 'country' : 'countries'}
          </p>
        </Card>
      </div>

      {/* Simple Search & Timeframe Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-4 rounded-lg border border-slate-200/90">
        <div className="relative flex-1">
          <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Search by city or country..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-md text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20 focus:border-[#1E90FF]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-md text-xs font-semibold">
            {[
              { id: '1', label: '24h' },
              { id: '7', label: '7 Days' },
              { id: '30', label: '30 Days' },
              { id: 'all', label: 'All Time' }
            ].map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => {
                  setDaysFilter(tf.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                  daysFilter === tf.id
                    ? 'bg-white text-slate-900 font-bold border border-slate-200/70'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => fetchLocations(true)}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-all cursor-pointer disabled:opacity-60"
          >
            <FiRefreshCw className={`w-3.5 h-3.5 text-[#1E90FF] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Ranked Locations Table */}
      <Card className="bg-white border border-slate-200/90 rounded-lg overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Where the Website Is Doing Best
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Locations ranked by visitor traffic
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 bg-red-50 border-b border-red-100 text-xs sm:text-sm text-red-700 font-medium">
            {errorMsg}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[560px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4 w-16">Rank</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4 w-28 text-right">Visits</th>
                <th className="py-3 px-4 w-56">Traffic Share</th>
                <th className="py-3 px-4 w-36 text-right">Last Active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <div className="inline-flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-[#1E90FF] border-t-transparent rounded-full animate-spin" />
                      <span>Loading top locations...</span>
                    </div>
                  </td>
                </tr>
              ) : locations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    No location data found for the selected timeframe.
                  </td>
                </tr>
              ) : (
                locations.map((item) => {
                  const relativeWidth = Math.max(4, Math.round((item.visits / maxVisits) * 100));
                  const isTopThree = item.rank <= 3;

                  return (
                    <tr key={`${item.rank}-${item.location}`} className="hover:bg-slate-50/80 transition-colors">
                      {/* Rank */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${
                            item.rank === 1
                              ? 'bg-blue-100 text-[#1E90FF]'
                              : isTopThree
                                ? 'bg-slate-100 text-slate-800'
                                : 'text-slate-500'
                          }`}
                        >
                          #{item.rank}
                        </span>
                      </td>

                      {/* Location */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2 font-semibold text-slate-900">
                          <FiMapPin className="w-3.5 h-3.5 text-[#1E90FF] flex-shrink-0" />
                          <span>{item.location}</span>
                          {item.countryCode && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-50 text-[#1E90FF]">
                              {item.countryCode}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Visits */}
                      <td className="py-3.5 px-4 text-right font-bold text-slate-900 whitespace-nowrap">
                        {item.visits.toLocaleString()}
                      </td>

                      {/* Traffic Share */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#1E90FF] rounded-full transition-all"
                              style={{ width: `${relativeWidth}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-slate-600 w-12 text-right tabular-nums">
                            {item.share}%
                          </span>
                        </div>
                      </td>

                      {/* Last Active */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <FiClock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{formatRelativeTime(item.lastVisit)}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-slate-50/70 text-xs text-slate-600">
          <div>
            Showing{' '}
            <span className="font-semibold text-slate-900">
              {pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1}
            </span>
            –
            <span className="font-semibold text-slate-900">
              {Math.min(pagination.page * pagination.limit, pagination.total)}
            </span>{' '}
            of <span className="font-semibold text-slate-900">{pagination.total.toLocaleString()}</span> locations
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={pagination.page <= 1 || isLoading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer"
            >
              <FiChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            <span className="font-semibold text-slate-700 px-2">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              disabled={pagination.page >= pagination.totalPages || isLoading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Next
              <FiChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
