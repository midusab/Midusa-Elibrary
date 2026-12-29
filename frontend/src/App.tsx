import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Flame, X } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { CartProvider } from './context/CartContext';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { CookieProvider } from './context/CookieContext';
import { CategoryProvider } from './context/CategoryContext';
import { WishlistProvider } from './context/WishlistContext';
import { FlashSaleProvider, useFlashSale } from './context/FlashSaleContext';
import { CurrencyProvider } from './context/CurrencyContext';
import Navigation from './components/Navigation';
import Footer from './components/layout/Footer';
import WhatsAppButton from './components/common/WhatsAppButton';
import { PageSkeleton } from './components/ui/LoadingSkeleton';

// Primary landing view is eager for instant LCP without lazy chunk flash
import Hero from './pages/Hero';

// Secondary routes & non-critical overlays are code-split to slash initial mobile JS payload
const BookDetails = lazy(() => import('./pages/BookDetails'));
const Categories = lazy(() => import('./pages/Categories'));
const CategoryLanding = lazy(() => import('./pages/CategoryLanding'));
const Library = lazy(() => import('./pages/Library'));
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const Legal = lazy(() => import('./pages/Legal'));
const AuthorPage = lazy(() => import('./pages/AuthorPage'));
const NotFound = lazy(() => import('./pages/NotFound'));
const AuthModal = lazy(() => import('./components/auth/AuthModal'));
const CookieConsentModal = lazy(() => import('./components/common/CookieConsentModal'));
const WelcomeTourModal = lazy(() => import('./components/common/WelcomeTourModal'));

import { useAuth } from './context/AuthContext';
import { useToast } from './context/ToastContext';
import { recordSiteVisit } from './services/api';
import { popOAuthRedirect } from './utils/redirectProtection';

import ProtectedRoute from './components/auth/ProtectedRoute';
import AdminRoute from './components/auth/AdminRoute';

/**
 * Fixed full-width flash sale banner pinned to the bottom of the viewport.
 * Only visible when a flash sale is live. Dismissible for the session.
 */
function FlashSaleBottomBar() {
  const { isLive, flashSale, countdown, remainingSeconds } = useFlashSale();
  const [dismissed, setDismissed] = useState(false);

  if (!isLive || !flashSale || dismissed) return null;

  const isRedZone = remainingSeconds > 0 && remainingSeconds < 3600;

  return (
    <div
      className="fixed bottom-0 inset-x-0 z-[9990] w-full"
      role="banner"
      aria-label="Flash sale promotion"
    >
      <div
        className={`bg-[#090b10]/95 backdrop-blur-xl text-white border-t shadow-[0_-12px_32px_rgba(0,0,0,0.35)] ${
          isRedZone ? 'border-[#F40009]/50' : 'border-white/15'
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left spacer for centering on desktop */}
          <div className="hidden sm:block w-16 flex-shrink-0" />

          {/* Centre content */}
          <div className="flex-1 flex items-center justify-center gap-2 sm:gap-3 text-center flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F40009] text-white text-[10px] font-black uppercase tracking-wider shadow-[0_0_16px_rgba(244,0,9,0.45)]">
              <Flame className="w-3 h-3 fill-white animate-pulse flex-shrink-0" />
              {isRedZone ? 'Ending Soon' : 'Flash Sale'}
            </span>

            <span className="text-xs sm:text-sm font-bold tracking-tight text-white">
              {flashSale.discountPercent}% OFF
            </span>

            <div className="inline-flex items-center gap-1 font-mono text-[11px] sm:text-xs font-bold tabular-nums">
              <span className="px-1.5 py-0.5 rounded-md bg-white/10 border border-white/10 text-white">
                {countdown.hours}h
              </span>
              <span className="text-white/40">:</span>
              <span className="px-1.5 py-0.5 rounded-md bg-white/10 border border-white/10 text-white">
                {countdown.minutes}m
              </span>
              <span className="text-white/40">:</span>
              <span className="px-1.5 py-0.5 rounded-md bg-[#F40009]/25 border border-[#F40009]/40 text-[#ff6b72]">
                {countdown.seconds}s
              </span>
            </div>

            <Link
              to="/library"
              className="inline-flex items-center gap-1 px-3.5 py-1 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs font-bold transition-colors flex-shrink-0 shadow-xs"
            >
              Claim Deals &rarr;
            </Link>
          </div>

          {/* Dismiss button */}
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss flash sale banner"
            className="w-9 sm:w-16 flex-shrink-0 flex items-center justify-end"
          >
            <span className="p-1.5 rounded-full hover:bg-white/15 transition-colors cursor-pointer">
              <X className="w-4 h-4" />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

function AppLifecycleHandlers() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { success } = useToast();

  useEffect(() => {
    if (location.pathname.startsWith('/admin')) return;

    // Weekly site visit cycle: visitor session expires after 7 days, recorded data rolls over, and resets for next week
    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    let visitorId = localStorage.getItem('elibrary_visitor_id');
    const weekStartStr = localStorage.getItem('elibrary_visitor_week_start');
    const weekStart = weekStartStr ? parseInt(weekStartStr, 10) : 0;

    if (!visitorId || !weekStart || (now - weekStart > SEVEN_DAYS_MS)) {
      visitorId = 'v_' + Math.random().toString(36).substring(2, 10);
      localStorage.setItem('elibrary_visitor_id', visitorId);
      localStorage.setItem('elibrary_visitor_week_start', String(now));
    }

    let cancelled = false;

    const sendVisit = async () => {
      let cachedGeo: Record<string, any> | null = null;
      try {
        const stored = sessionStorage.getItem('elibrary_edge_geo');
        if (stored) {
          cachedGeo = JSON.parse(stored);
        } else if (
          typeof window !== 'undefined' &&
          !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)
        ) {
          const geoRes = await fetch('/api/geo').catch(() => null);
          if (geoRes && geoRes.ok) {
            const geoJson = await geoRes.json().catch(() => null);
            if (geoJson && geoJson.detected) {
              cachedGeo = {
                city: geoJson.city || '',
                countryCode: geoJson.countryCode || '',
                countryName: geoJson.countryName || '',
              };
              sessionStorage.setItem('elibrary_edge_geo', JSON.stringify(cachedGeo));
            }
          }
        }
      } catch {
        // Non-blocking geo fallback
      }

      if (cancelled) return;

      recordSiteVisit(
        {
          visitorId,
          userId: user?.id || null,
          accountName: user?.fullname || user?.name || '',
          accountEmail: user?.email || '',
          pagePath: location.pathname,
          referrer: document.referrer || '',
          geo: cachedGeo,
        },
        user?.token || null
      );
    };

    // Defer visit tracking until browser is idle so it never competes with mobile LCP
    const scheduleIdle =
      typeof window !== 'undefined' && 'requestIdleCallback' in window
        ? (cb: () => void) => (window as any).requestIdleCallback(cb, { timeout: 3000 })
        : (cb: () => void) => window.setTimeout(cb, 2000);
    const cancelIdle =
      typeof window !== 'undefined' && 'cancelIdleCallback' in window
        ? (id: number) => (window as any).cancelIdleCallback(id)
        : (id: number) => window.clearTimeout(id);

    const idleId = scheduleIdle(() => {
      if (!cancelled) void sendVisit();
    });

    return () => {
      cancelled = true;
      cancelIdle(idleId);
    };
  }, [location.pathname, user?.id, user?.email, user?.fullname, user?.name, user?.token]);

  // Handle post-redirect OAuth welcome toast and navigation.
  // This only runs after a full-page Google OAuth redirect (not popup).
  // The 'pending_login_toast' key is set by AuthContext after getRedirectResult() resolves.
  // We check for a 'oauth_redirect_handled' sentinel to prevent double navigation
  // if the AuthModal's handlePostAuth already navigated the user.
  useEffect(() => {
    const pendingToast = sessionStorage.getItem('pending_login_toast');
    if (!pendingToast) return;

    // If AuthModal already handled post-auth navigation, skip navigating again
    const alreadyHandled = sessionStorage.getItem('oauth_redirect_handled');
    sessionStorage.removeItem('pending_login_toast');
    sessionStorage.removeItem('oauth_redirect_handled');

    try {
      const data = JSON.parse(pendingToast);
      if (!alreadyHandled) {
        if (data.isAdmin) {
          success(`Welcome back, Administrator! Signed in as ${data.name}.`);
        } else {
          success(`Welcome, ${data.name}! Signed in successfully.`);
        }
        const target = popOAuthRedirect(null);
        if (target) {
          navigate(target, { replace: true });
        }
      }
    } catch {
      // ignore parse errors
    }
  }, [success, navigate]);

  return null;
}

/**
 * Fallback handler when users access /login or /register URLs directly.
 * Instead of separate auth pages, opens the unified popup modal seamlessly.
 */
function AuthPopupRedirect({ mode = 'signin' }) {
  const { openAuthModal } = useAuth();
  const location = useLocation();

  useEffect(() => {
    const queryParams = new URLSearchParams(location.search);
    const redirectTarget = queryParams.get('redirect') || null;
    openAuthModal({ initialMode: mode, redirectPath: redirectTarget });
  }, [openAuthModal, mode, location.search]);

  return <Navigate to="/" replace />;
}

export default function App() {
  return (
    <Router>
      <ThemeProvider>
        <AuthProvider>
          <CartProvider>
            <ToastProvider>
              <CookieProvider>
                <CategoryProvider>
                  <WishlistProvider>
                    <CurrencyProvider>
                    <FlashSaleProvider>
                      <AppLifecycleHandlers />
                      {/* Minimal global overlays (code-split so initial load stays ultra-fast) */}
                      <WhatsAppButton />
                      <Suspense fallback={null}>
                        <AuthModal />
                        <WelcomeTourModal />
                        <CookieConsentModal />
                      </Suspense>
                    <div className="min-h-screen flex flex-col bg-white text-slate-900 overflow-x-hidden w-full relative">
                      <div className="fixed inset-0 pointer-events-none -z-10 bg-white" aria-hidden="true" />

                      <Navigation />

                      {/* ── Fixed Flash Sale Bottom Bar ── */}
                      <FlashSaleBottomBar />

                      <main className="flex-1 pt-16 bg-transparent">
                        <Suspense fallback={<PageSkeleton />}>
                          <Routes>
                            <Route path="/" element={<Hero />} />
                            <Route path="/categories" element={<Categories />} />
                            <Route path="/categories/:slug" element={<CategoryLanding />} />
                            <Route path="/library" element={<Library />} />
                            <Route path="/books/:slug" element={<BookDetails />} />
                            <Route path="/book/:id" element={<BookDetails />} />
                            <Route path="/cart" element={<Cart />} />
                            <Route path="/checkout" element={<Checkout />} />
                            {/* Authentication is handled purely via modal popup */}
                            <Route path="/login" element={<AuthPopupRedirect mode="signin" />} />
                            <Route path="/register" element={<AuthPopupRedirect mode="register" />} />
                            <Route
                              path="/dashboard"
                              element={
                                <ProtectedRoute>
                                  <Dashboard />
                                </ProtectedRoute>
                              }
                            />
                            <Route
                              path="/wishlist"
                              element={
                                <ProtectedRoute>
                                  <Dashboard initialTab="favorites" />
                                </ProtectedRoute>
                              }
                            />
                            <Route
                              path="/admin"
                              element={
                                <AdminRoute>
                                  <AdminDashboard />
                                </AdminRoute>
                              }
                            />
                            <Route path="/author/:name" element={<AuthorPage />} />
                            <Route path="/legal" element={<Legal />} />
                            <Route path="/refund-policy" element={<Legal />} />
                            <Route path="/privacy" element={<Legal />} />
                            <Route path="/terms" element={<Legal />} />
                            <Route path="*" element={<NotFound />} />
                          </Routes>
                        </Suspense>
                      </main>
                      <Footer />
                    </div>
                    </FlashSaleProvider>
                    </CurrencyProvider>
                  </WishlistProvider>
                </CategoryProvider>
              </CookieProvider>
            </ToastProvider>
          </CartProvider>
        </AuthProvider>
      </ThemeProvider>
    </Router>
  );
}