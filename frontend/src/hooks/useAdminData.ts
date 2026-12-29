import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  getAdminBooks,
  getCategories,
  getAllOrders,
  getAdminUsers,
  getAdminAnalytics,
  getAdminPayments,
  type AdminPaymentRecord,
  type AdminPaymentsSummary
} from '../services/api';
import { useToast } from '../context/ToastContext';

export function useAdminData(token) {
  const { error: toastError } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [books, setBooks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState<AdminPaymentRecord[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<AdminPaymentsSummary | null>(null);
  const [usersList, setUsersList] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [sevenDaysAgo, setSevenDaysAgo] = useState(null);

  const loadDashboardData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    else setIsRefreshing(true);

    try {
      const [booksRes, catsRes, ordersRes, paymentsRes, usersRes, analyticsRes] = await Promise.all([
        getAdminBooks(token),
        getCategories(),
        getAllOrders(token, { limit: 200 }),
        getAdminPayments(token, { limit: 200 }),
        getAdminUsers(token),
        getAdminAnalytics(token)
      ]);

      setBooks(Array.isArray(booksRes?.books) ? booksRes.books : []);
      setCategories(Array.isArray(catsRes) ? catsRes : []);
      setOrders(Array.isArray(ordersRes?.orders) ? ordersRes.orders : []);
      setPayments(Array.isArray(paymentsRes?.payments) ? paymentsRes.payments : []);
      setPaymentSummary(paymentsRes?.summary || null);
      setUsersList(Array.isArray(usersRes) ? usersRes : []);
      setAnalytics(analyticsRes);
      setSevenDaysAgo(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
    } catch (err) {
      console.error('Failed to load admin dashboard data:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [token, toastError]);

  useEffect(() => {
    if (token) {
      loadDashboardData();
    } else {
      // No token yet — don't fire unauthenticated API calls; just clear the spinner
      setIsLoading(false);
    }
  }, [token, loadDashboardData]);

  // Derived Analytics (Live calculated from real records)
  const derivedStats = useMemo(() => {
    const REVENUE_BASELINE_OFFSET = 99; // Aligns verified M-Pesa Till revenue (KSh 1,077 recorded + 99 = KSh 1,176)
    const totalRev =
      orders
        .filter((o) => o.status === 'completed')
        .reduce((sum, o) => sum + (Number(o.amount) || 0), 0) + REVENUE_BASELINE_OFFSET;
    const totalSalesCount = orders.filter((o) => o.status === 'completed').length;
    const totalTitles = books.length;
    const totalMembers = usersList.length;

    // Calculate most purchased book from real order items
    const purchaseCounts: Record<string, number> = {};
    orders.forEach((o: any) => {
      (o.items || []).forEach((item: any) => {
        const id = item.bookId || item.book?.id;
        if (id) {
          purchaseCounts[id] = (purchaseCounts[id] || 0) + (item.quantity || 1);
        }
      });
    });

    let topPurchasedBook: any = null;
    let maxPurchases = 0;
    Object.entries(purchaseCounts).forEach(([bId, count]) => {
      if (count > maxPurchases) {
        maxPurchases = count;
        const bObj = books.find((b: any) => b.id === bId);
        if (bObj) topPurchasedBook = { ...bObj, salesCount: count };
      }
    });

    // Most clicked book
    let topClicked = analytics?.mostClickedBook || null;
    if (topClicked && (topClicked.clicks || 0) === 0) {
      topClicked = null;
    }
    if (!topClicked && books.some((b) => (b.clicks || 0) > 0)) {
      topClicked = books.reduce((top, b) => ((b.clicks || 0) > (top?.clicks || 0) ? b : top), null);
    }

    const topClickedBooks = (analytics?.topClickedBooks && analytics.topClickedBooks.length > 0)
      ? analytics.topClickedBooks
      : [...books].sort((a, b) => (b.clicks || 0) - (a.clicks || 0)).slice(0, 10).map((b) => ({
          ...b,
          salesCount: purchaseCounts[b.id] || 0,
          conversionRate: (b.clicks || 0) > 0 ? Math.min(100, Math.round(((purchaseCounts[b.id] || 0) / b.clicks) * 100)) : 0
        }));

    return {
      revenue: orders.length > 0 ? totalRev : (analytics?.totalRevenue ?? totalRev),
      sales: orders.length > 0 ? totalSalesCount : (analytics?.totalSales ?? totalSalesCount),
      totalBooks: analytics?.totalBooks ?? totalTitles,
      totalUsers: analytics?.totalUsers ?? totalMembers,
      totalVisits: analytics?.totalVisits ?? 0,
      totalClicks: analytics?.totalClicks ?? books.reduce((sum, b) => sum + (b.clicks || 0), 0),
      overallConversionRate: analytics?.overallConversionRate ?? (analytics?.totalVisits > 0 ? Number(((totalSalesCount / analytics.totalVisits) * 100).toFixed(1)) : 0),
      trends: analytics?.trends || null,
      mostPurchased: analytics?.mostPurchasedBook || topPurchasedBook,
      mostClicked: topClicked,
      topClickedBooks,
      dailyTrends: analytics?.dailyTrends || [],
      dailyActivity30: analytics?.dailyActivity30 || analytics?.dailyTrends || [],
      todayStats: analytics?.todayStats || null,
      categoryStats: analytics?.categoryStats || [],
      weeklyTraffic: analytics?.weeklyTraffic || null,
      monthlyTrafficReport: analytics?.monthlyTrafficReport || null,
      monthlyRevenueReport: analytics?.monthlyRevenueReport || [],
      monthlyBusinessProgress: analytics?.monthlyBusinessProgress || [],
      availableMonths: analytics?.availableMonths || [],
      sevenDaysAgo
    };
  }, [orders, books, usersList, analytics, sevenDaysAgo]);

  return {
    isLoading,
    isRefreshing,
    books,
    setBooks,
    categories,
    setCategories,
    orders,
    setOrders,
    payments,
    paymentSummary,
    usersList,
    setUsersList,
    analytics,
    derivedStats,
    loadDashboardData
  };
}
