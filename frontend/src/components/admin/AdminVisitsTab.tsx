import { useState, useEffect, useCallback } from 'react';
import {
  FiGlobe,
  FiMapPin,
  FiMonitor,
  FiSmartphone,
  FiTablet,
  FiCpu,
  FiSearch,
  FiRefreshCw,
  FiUser,
  FiUsers,
  FiExternalLink,
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiShield
} from 'react-icons/fi';
import Card from '../ui/Card';
import { getAdminSiteVisits } from '../../services/api';

interface VisitAccount {
  isGuest: boolean;
  userId: string | null;
  name: string;
  email: string;
  role: string;
}

interface SiteVisitItem {
  id: string;
  time: string;
  ipAddress: string;
  location: string;
  city: string;
  region: string;
  country: string;
  countryCode: string;
  device: string;
  deviceType: string;
  browser: string;
  os: string;
  userAgent: string;
  page: string;
  referrer: string;
  visitorId: string;
  account: VisitAccount;
}

interface VisitsSummary {
  totalVisits: number;
  uniqueIps: number;
  signedInVisits: number;
  guestVisits: number;
  mobileVisits: number;
  desktopVisits: number;
  topLocations: Array<{ location: string; count: number }>;
  topPages: Array<{ pagePath: string; count: number }>;
}

interface AdminVisitsTabProps {
  token?: string;
}

function formatRelativeTime(isoDate: string): string {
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

function formatExactTime(isoDate: string): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function DeviceIcon({ deviceType }: { deviceType: string }) {
  const normalized = String(deviceType || '').toLowerCase();
  if (normalized === 'mobile') return <FiSmartphone className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />;
  if (normalized === 'tablet') return <FiTablet className="w-3.5 h-3.5 text-purple-600 flex-shrink-0" />;
  if (normalized === 'bot') return <FiCpu className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />;
  return <FiMonitor className="w-3.5 h-3.5 text-[#1E90FF] flex-shrink-0" />;
}

export default function AdminVisitsTab({ token }: AdminVisitsTabProps) {
  const [visits, setVisits] = useState<SiteVisitItem[]>([]);
  const [summary, setSummary] = useState<VisitsSummary>({
    totalVisits: 0,
    uniqueIps: 0,
    signedInVisits: 0,
    guestVisits: 0,
    mobileVisits: 0,
    desktopVisits: 0,
    topLocations: [],
    topPages: []
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 50,
    total: 0,
    totalPages: 1
  });

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [deviceFilter, setDeviceFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [daysFilter, setDaysFilter] = useState('30');
  const [page, setPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchVisits = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setIsLoading(true);
      else setIsRefreshing(true);
      setErrorMsg(null);

      try {
        const data = await getAdminSiteVisits(token, {
          page,
          limit: 50,
          search: debouncedSearch,
          device: deviceFilter,
          account: accountFilter,
          days: daysFilter
        });
        setVisits(Array.isArray(data?.visits) ? data.visits : []);
        if (data?.pagination) setPagination(data.pagination);
        if (data?.summary) setSummary(data.summary);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Could not load website visit logs.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [token, page, debouncedSearch, deviceFilter, accountFilter, daysFilter]
  );

  useEffect(() => {
    fetchVisits(false);
  }, [fetchVisits]);

  const topLocation = summary.topLocations?.[0] || null;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-2">
            Total Website Opens
          </span>
          <div className="flex items-center justify-between">
            <h3 className="text-2xl font-bold text-slate-900">{summary.totalVisits.toLocaleString()}</h3>
            <div className="w-8 h-8 rounded-md bg-blue-50 text-[#1E90FF] flex items-center justify-center">
              <FiGlobe className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-2">
            {daysFilter === 'all' ? 'All recorded history' : `Last ${daysFilter} day${daysFilter === '1' ? '' : 's'}`}
          </p>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-2">
            Unique IP Addresses
          </span>
          <div className="flex items-center justify-between">
            <h3 className="text-2xl font-bold text-slate-900">{summary.uniqueIps.toLocaleString()}</h3>
            <div className="w-8 h-8 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <FiShield className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-2">
            {summary.mobileVisits} mobile · {summary.desktopVisits} desktop
          </p>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-2">
            Accounts vs Guests
          </span>
          <div className="flex items-center justify-between">
            <h3 className="text-2xl font-bold text-slate-900">
              {summary.signedInVisits.toLocaleString()}{' '}
              <span className="text-sm font-semibold text-slate-400">/ {summary.guestVisits.toLocaleString()}</span>
            </h3>
            <div className="w-8 h-8 rounded-md bg-purple-50 text-purple-600 flex items-center justify-center">
              <FiUsers className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-2">Signed-in members / Guest opens</p>
        </Card>

        <Card className="p-4 sm:p-5 bg-white border border-slate-200/90 rounded-lg">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-2">
            Top Location
          </span>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-slate-900 truncate" title={topLocation?.location || 'No data'}>
              {topLocation ? topLocation.location : '—'}
            </h3>
            <div className="w-8 h-8 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
              <FiMapPin className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-2">
            {topLocation ? `${topLocation.count.toLocaleString()} opens from this area` : 'Waiting for geo data'}
          </p>
        </Card>
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-col gap-3 bg-white p-4 rounded-lg border border-slate-200/90">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Search by IP address, city/country, device, page path, or account..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-md text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20 focus:border-[#1E90FF]"
            />
          </div>

          <button
            type="button"
            onClick={() => fetchVisits(true)}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-all cursor-pointer disabled:opacity-60"
          >
            <FiRefreshCw className={`w-3.5 h-3.5 text-[#1E90FF] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh Log'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Timeframe Filter */}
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

          {/* Device Filter */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-md text-xs font-semibold">
            {[
              { id: 'all', label: 'All Devices' },
              { id: 'Desktop', label: 'Desktop' },
              { id: 'Mobile', label: 'Mobile' },
              { id: 'Tablet', label: 'Tablet' }
            ].map((df) => (
              <button
                key={df.id}
                type="button"
                onClick={() => {
                  setDeviceFilter(df.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                  deviceFilter === df.id
                    ? 'bg-white text-slate-900 font-bold border border-slate-200/70'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {df.label}
              </button>
            ))}
          </div>

          {/* Account Filter */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-md text-xs font-semibold">
            {[
              { id: 'all', label: 'All Visitors' },
              { id: 'signed_in', label: 'Signed-in' },
              { id: 'guest', label: 'Guests' }
            ].map((af) => (
              <button
                key={af.id}
                type="button"
                onClick={() => {
                  setAccountFilter(af.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                  accountFilter === af.id
                    ? 'bg-white text-slate-900 font-bold border border-slate-200/70'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {af.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Visits Table */}
      <Card className="bg-white border border-slate-200/90 rounded-lg overflow-hidden">
        {errorMsg && (
          <div className="p-4 bg-red-50 border-b border-red-100 text-xs sm:text-sm text-red-700 font-medium">
            {errorMsg}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-4">Time</th>
                <th className="py-3.5 px-4">IP Address</th>
                <th className="py-3.5 px-4">Location</th>
                <th className="py-3.5 px-4">Device</th>
                <th className="py-3.5 px-4">Page</th>
                <th className="py-3.5 px-4">Account</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <div className="inline-flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-[#1E90FF] border-t-transparent rounded-full animate-spin" />
                      <span>Loading website access logs...</span>
                    </div>
                  </td>
                </tr>
              ) : visits.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    No website opens found for the selected filters.
                  </td>
                </tr>
              ) : (
                visits.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* 1. Time */}
                    <td className="py-3 px-4 whitespace-nowrap align-top">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <FiClock className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                        <span>{formatRelativeTime(v.time)}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 pl-5">
                        {formatExactTime(v.time)}
                      </div>
                    </td>

                    {/* 2. IP Address */}
                    <td className="py-3 px-4 whitespace-nowrap align-top">
                      <span className="inline-block font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200/80">
                        {v.ipAddress}
                      </span>
                    </td>

                    {/* 3. Location */}
                    <td className="py-3 px-4 align-top">
                      <div className="flex items-center gap-1.5 font-medium text-slate-800">
                        <FiMapPin className="w-3.5 h-3.5 text-[#1E90FF] flex-shrink-0" />
                        <span>{v.location || 'Unknown'}</span>
                        {v.countryCode && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-50 text-[#1E90FF]">
                            {v.countryCode}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 4. Device */}
                    <td className="py-3 px-4 align-top" title={v.userAgent || v.device}>
                      <div className="flex items-center gap-1.5 font-medium text-slate-800">
                        <DeviceIcon deviceType={v.deviceType} />
                        <span>{v.deviceType || 'Unknown'}</span>
                      </div>
                      {(v.browser || v.os) && (
                        <div className="text-[11px] text-slate-500 mt-0.5 pl-5">
                          {[v.browser, v.os].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>

                    {/* 5. Page */}
                    <td className="py-3 px-4 align-top max-w-[220px]">
                      <a
                        href={v.page || '/'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-xs text-[#1E90FF] hover:underline break-all"
                        title={v.page || '/'}
                      >
                        <span className="truncate max-w-[185px]">{v.page || '/'}</span>
                        <FiExternalLink className="w-3 h-3 flex-shrink-0 opacity-70" />
                      </a>
                      {v.referrer && (
                        <div
                          className="text-[11px] text-slate-400 truncate mt-0.5 max-w-[200px]"
                          title={`Referrer: ${v.referrer}`}
                        >
                          from {v.referrer.replace(/^https?:\/\//i, '')}
                        </div>
                      )}
                    </td>

                    {/* 6. Account */}
                    <td className="py-3 px-4 align-top">
                      {v.account.isGuest ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                            <FiUser className="w-3 h-3" />
                            Guest
                          </span>
                          {v.visitorId && (
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                              {v.visitorId}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div>
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                            <span>{v.account.name}</span>
                            {v.account.role === 'admin' && (
                              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">
                                Admin
                              </span>
                            )}
                          </div>
                          {v.account.email && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                              {v.account.email}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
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
            of <span className="font-semibold text-slate-900">{pagination.total.toLocaleString()}</span> opens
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
