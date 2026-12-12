import { useState, useRef, useEffect, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Search,
  ShoppingCart,
  Menu,
  X,
  LogOut,
  User,
  ShieldCheck,
  ArrowRight,
  Heart,
  BookOpen,
  FileText,
  Globe,
  Check,
  ChevronDown
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { DISPLAY_CURRENCIES } from '../utils/currency';
import { resolveCoverUrl } from '../utils/imageUrl';
import { getBookPath } from '../utils/seo';


import { searchBooksFast, searchBooksInstantSync, prefetchBooksCatalog } from '../services/api';
import { getHighlightSegments } from '../utils/search';
import Logo from '../assets/logo.jpg';

export default function Navigation() {
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isCurrencyMenuOpen, setIsCurrencyMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [isSearching, setIsSearching] = useState(false);
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const [cartAnimate, setCartAnimate] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);

  const userMenuRef = useRef(null);
  const currencyMenuRef = useRef<HTMLDivElement | null>(null);
  const searchContainerRef = useRef(null);

  const location = useLocation();
  const navigate = useNavigate();

  const { cartCount } = useCart();
  const { wishlistCount } = useWishlist();
  const { user, logout, isAdmin, openAuthModal } = useAuth();
  const {
    currency,
    countryCode,
    countryName,
    isManualOverride,
    setCurrency,
    resetToAutoGeo,
    formatPrice,
  } = useCurrency();

  // Trigger subtle visual pulse on cart badge whenever cart count changes
  const prevCountRef = useRef(cartCount);
  useEffect(() => {
    if (cartCount > prevCountRef.current) {
      setCartAnimate(true);
      const t = setTimeout(() => setCartAnimate(false), 800);
      return () => clearTimeout(t);
    }
    prevCountRef.current = cartCount;
  }, [cartCount]);

  // Detect scroll position to dynamically adapt floating navbar height and elevation
  const [isScrolled, setIsScrolled] = useState(false);
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Keep search input in sync with URL search param on /library page during render
  const currentUrlSearch = location.pathname === '/library'
    ? (new URLSearchParams(location.search).get('search') || '')
    : '';
  const [prevUrlSearch, setPrevUrlSearch] = useState(currentUrlSearch);
  if (currentUrlSearch !== prevUrlSearch) {
    setPrevUrlSearch(currentUrlSearch);
    setSearchQuery(currentUrlSearch);
  }

  // Close menus when route changes
  const [prevPathname, setPrevPathname] = useState(location.pathname);
  if (location.pathname !== prevPathname) {
    setPrevPathname(location.pathname);
    setIsMobileMenuOpen(false);
    setIsMobileSearchOpen(false);
    setIsUserMenuOpen(false);
    setIsCurrencyMenuOpen(false);
    setIsSuggestionsOpen(false);
  }

  // Handle outside click to close popups
  useEffect(() => {
    function handleClickOutside(event) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setIsUserMenuOpen(false);
      }
      if (currencyMenuRef.current && !currencyMenuRef.current.contains(event.target)) {
        setIsCurrencyMenuOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target)) {
        setIsSuggestionsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Pre-warm full compact search index on idle + support "/" shortcut to focus search
  useEffect(() => {
    const idleTimer = setTimeout(() => {
      prefetchBooksCatalog();
    }, 800);

    const handleGlobalKey = (e) => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        e.key === '/' &&
        activeEl?.tagName !== 'INPUT' &&
        activeEl?.tagName !== 'TEXTAREA' &&
        !activeEl?.isContentEditable
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleGlobalKey);
    return () => {
      clearTimeout(idleTimer);
      window.removeEventListener('keydown', handleGlobalKey);
    };
  }, []);

  // Instant 0ms local search + fast abort-controlled backend fallback
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setActiveSuggestionIdx(-1);
      return;
    }

    // 1. Try 0ms synchronous search on full warmed catalog index
    const instant = searchBooksInstantSync(trimmed, 6);
    if (instant !== null) {
      setSuggestions(instant);
      setActiveSuggestionIdx(-1);
      setIsSuggestionsOpen(true);
      setIsSearching(false);
      return;
    }

    // 2. Fallback to compact backend search with AbortController
    let isMounted = true;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        const results = await searchBooksFast(trimmed, { limit: 6, signal: controller.signal });
        if (isMounted) {
          setSuggestions(Array.isArray(results) ? results : []);
          setActiveSuggestionIdx(-1);
          setIsSuggestionsOpen(true);
        }
      } catch (err) {
        if (err?.name !== 'AbortError' && isMounted) {
          setSuggestions([]);
        }
      } finally {
        if (isMounted) setIsSearching(false);
      }
    }, 50);

    return () => {
      isMounted = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const handleQueryChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (val.trim().length < 2) {
      setSuggestions([]);
      setIsSuggestionsOpen(false);
    }
  };

  const handleSearchSubmit = useCallback((e?: any) => {
    if (e) e.preventDefault();
    const trimmed = searchQuery.trim();
    setIsSuggestionsOpen(false);
    setIsMobileMenuOpen(false);
    setIsMobileSearchOpen(false);

    if (trimmed) {
      navigate(`/library?search=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/library');
    }
  }, [searchQuery, navigate]);

  const handleClearSearch = () => {
    setSearchQuery('');
    setSuggestions([]);
    setIsSuggestionsOpen(false);
    if (location.pathname === '/library') {
      navigate('/library');
    }
  };

  const handleSelectBook = (bookOrId) => {
    setIsSuggestionsOpen(false);
    setIsMobileMenuOpen(false);
    const targetPath = typeof bookOrId === 'object' && bookOrId !== null
      ? getBookPath(bookOrId)
      : `/book/${bookOrId}`;
    navigate(targetPath);
  };

  const handleLogout = async () => {
    setIsUserMenuOpen(false);
    await logout();
    navigate('/');
  };

  const isActive = (path) => location.pathname === path;

  return (
    <header className={`fixed top-0 inset-x-0 z-50 w-full bg-white transition-all duration-200 ${
      isScrolled
        ? 'border-b border-[#dadce0] shadow-[0_1px_4px_rgba(60,64,67,0.14)]'
        : 'border-b border-[#e8eaed]'
    }`}>
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8">
        <nav className="w-full h-16 flex items-center justify-between">
        <div className="flex items-center justify-between w-full h-full gap-2 sm:gap-4 md:gap-6">
          
          {/* 1. Left: Mobile Hamburger + Brand Logo */}
          <div className="flex items-center justify-start gap-1.5 sm:gap-2.5 flex-shrink-0 sm:min-w-[180px] md:min-w-[205px]">
            <button
              type="button"
              onClick={() => {
                setIsMobileSearchOpen(false);
                setIsMobileMenuOpen(!isMobileMenuOpen);
              }}
              className="w-10 h-10 sm:hidden rounded-full text-[#3c4043] hover:bg-[#f1f3f4] transition-colors cursor-pointer flex items-center justify-center flex-shrink-0"
              aria-label="Toggle menu"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5 text-[#202124]" /> : <Menu className="w-5 h-5 text-[#3c4043]" />}
            </button>

            <Link
              to="/"
              onClick={() => {
                setIsMobileMenuOpen(false);
                setIsMobileSearchOpen(false);
                if (location.pathname === '/') {
                  const heroEl = document.getElementById('hero-section');
                  if (heroEl) {
                    heroEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  } else {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                } else {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              className="flex items-center gap-2.5 group py-1 cursor-pointer"
              title="Midusa Elibrary Home"
            >
              <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center border border-[#dadce0] overflow-hidden flex-shrink-0">
                <img className="w-full h-full object-cover" src={Logo} alt="Midusa Elibrary Logo" width="36" height="36" />
              </div>
              <span className="hidden sm:inline text-lg sm:text-[19px] font-bold tracking-tight select-none font-display">
                <span className="text-[#202124]">Midusa</span>
                <span className="text-[#1E90FF]">Elibrary</span>
              </span>
            </Link>
          </div>

          {/* 2. Center: Red Shop Pill + Google Material 3 Full-Pill Search Bar */}
          <div className="flex-1 flex items-center justify-center gap-3 max-w-xl lg:max-w-2xl mx-auto">
            {/* DodgerBlue Shop Button (faded DodgerBlue on click/active) */}
            <Link
              to="/library"
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all duration-150 flex-shrink-0 active:bg-[#1E90FF]/60 active:border-[#1E90FF]/60 active:scale-[0.98] ${
                isActive('/library')
                  ? 'text-white bg-[#1E90FF]/75 border border-[#1E90FF]/75 hover:bg-[#1E90FF]/85'
                  : 'text-white bg-[#1E90FF] hover:bg-[#167CD9] shadow-xs border border-[#1E90FF]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Shop</span>
            </Link>

            {/* Google Play Store Full-Pill Search Bar */}
            <div
              className="flex-1 w-full relative hidden sm:flex"
              ref={searchContainerRef}
            >
            <form onSubmit={handleSearchSubmit} className="relative w-full flex items-center">
              <button
                type="submit"
                aria-label="Submit search"
                title="Search"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5f6368] hover:text-[#1E90FF] transition-colors p-1 rounded-full cursor-pointer z-10"
              >
                <Search className="w-4 h-4" />
              </button>

              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={handleQueryChange}
                onFocus={() => {
                  prefetchBooksCatalog();
                  if (searchQuery.trim().length >= 2) {
                    const instant = searchBooksInstantSync(searchQuery.trim(), 6);
                    if (instant !== null) setSuggestions(instant);
                    setIsSuggestionsOpen(true);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIsSuggestionsOpen(false);
                    setActiveSuggestionIdx(-1);
                  } else if (e.key === 'ArrowDown' && suggestions.length > 0) {
                    e.preventDefault();
                    setIsSuggestionsOpen(true);
                    setActiveSuggestionIdx((prev) => (prev + 1) % suggestions.length);
                  } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
                    e.preventDefault();
                    setActiveSuggestionIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
                  } else if (e.key === 'Enter' && activeSuggestionIdx >= 0 && suggestions[activeSuggestionIdx]) {
                    e.preventDefault();
                    handleSelectBook(suggestions[activeSuggestionIdx]);
                  }
                }}
                placeholder="Search books, authors, or genres (press /)"
                className="w-full pl-11 pr-10 py-2.5 bg-[#f1f3f4] hover:bg-[#e8eaed] focus:bg-white border border-transparent focus:border-[#dadce0] rounded-full text-sm text-[#202124] placeholder:text-[#5f6368] focus:outline-none focus:shadow-[0_1px_6px_rgba(32,33,36,0.18)] transition-all"
              />

              {searchQuery && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5f6368] hover:text-[#202124] hover:bg-[#e8eaed] cursor-pointer p-1 rounded-full z-10"
                  aria-label="Clear search"
                  title="Clear"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {/* Material 3 Search Suggestions Dropdown */}
            {isSuggestionsOpen && searchQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl p-2 border border-[#dadce0] shadow-[0_6px_20px_rgba(60,64,67,0.18)] z-50">
                {suggestions.length > 0 ? (
                  <div className="space-y-1">
                    <div className="px-3 py-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                      <span>Matching Titles</span>
                      <span>Quick Results</span>
                    </div>

                    {suggestions.map((book, idx) => (
                      <button
                        key={book.id}
                        type="button"
                        onClick={() => handleSelectBook(book)}
                        onMouseEnter={() => setActiveSuggestionIdx(idx)}
                        className={`w-full flex items-center gap-3 p-2 rounded-xl text-left transition-colors group cursor-pointer ${
                          idx === activeSuggestionIdx ? 'bg-[#E8F3FF]' : 'hover:bg-[#f1f3f4]'
                        }`}
                      >
                        <img
                          src={resolveCoverUrl(book.coverImage)}
                          alt={`${book.title} cover`}
                          width="36"
                          height="48"
                          className="w-9 h-12 object-cover rounded-lg bg-[#f8f9fa] flex-shrink-0 border border-[#e2e8f0]"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-[#202124] group-hover:text-[#1E90FF] truncate">
                            {getHighlightSegments(book.title || '', searchQuery).map((seg, sIdx) =>
                              seg.match ? (
                                <strong key={sIdx} className="font-bold text-black">
                                  {seg.text}
                                </strong>
                              ) : (
                                <span key={sIdx}>{seg.text}</span>
                              )
                            )}
                          </p>
                          <p className="text-[11px] text-[#64748b] truncate flex items-center gap-1.5 mt-0.5">
                            <span>{book.author}</span> ·
                            <span className="font-semibold text-[#202124]">{formatPrice(book.price)}</span>
                          </p>
                        </div>
                      </button>
                    ))}

                    <div className="border-t border-slate-100 mt-2 pt-1.5">
                      <button
                        type="button"
                        onClick={() => handleSearchSubmit()}
                        className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-[#1E90FF] hover:bg-blue-50 rounded-xl transition-colors cursor-pointer"
                      >
                        <span>View all catalog results for &ldquo;{searchQuery}&rdquo;</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : !isSearching ? (
                  <div className="px-4 py-3 text-center">
                    <p className="text-xs text-slate-500 font-medium">No direct book matches found</p>
                    <button
                      type="button"
                      onClick={() => handleSearchSubmit()}
                      className="mt-1 text-xs text-[#1E90FF] font-bold hover:underline cursor-pointer"
                    >
                      Search catalog for &ldquo;{searchQuery}&rdquo; &rarr;
                    </button>
                  </div>
                ) : (
                  <div className="px-4 py-3 text-center text-xs text-slate-400 font-medium">
                    Searching catalog...
                  </div>
                )}
              </div>
            )}
            </div>
          </div>

          {/* 3. Right: Currency Pill + Mobile Search + Wishlist + Cart + User Profile / Sign In */}
          <div className="flex items-center justify-end gap-1 sm:gap-2.5 flex-shrink-0 sm:min-w-[180px] md:min-w-[235px]">
            {/* Auto-Geolocated Currency Switcher Pill (Desktop/Tablet) */}
            <div className="relative hidden md:block" ref={currencyMenuRef}>
              <button
                type="button"
                onClick={() => setIsCurrencyMenuOpen((prev) => !prev)}
                aria-label={`Currency: ${currency}`}
                title={`Location: ${countryName || countryCode || 'Auto'} · Currency: ${currency}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[#dadce0] bg-white hover:bg-[#f8f9fa] text-xs font-semibold text-[#202124] transition-colors cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-[#1E90FF]" />
                <span>{currency}</span>
                <ChevronDown className="w-3 h-3 text-[#64748b]" />
              </button>

              {isCurrencyMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white border border-[#dadce0] rounded-2xl shadow-[0_8px_28px_rgba(32,33,36,0.14)] p-2 z-50">
                  <div className="px-2.5 py-2 border-b border-[#f1f3f4] mb-1 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748b]">
                        Region &amp; Currency
                      </p>
                      <p className="text-xs font-medium text-[#202124] truncate">
                        {countryName || countryCode || 'Kenya'}{' '}
                        <span className="text-[#64748b]">
                          ({isManualOverride ? 'Custom' : 'Auto'})
                        </span>
                      </p>
                    </div>
                    {isManualOverride && (
                      <button
                        type="button"
                        onClick={() => {
                          resetToAutoGeo();
                          setIsCurrencyMenuOpen(false);
                        }}
                        className="text-[11px] font-semibold text-[#1E90FF] hover:underline flex-shrink-0 cursor-pointer"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {DISPLAY_CURRENCIES.map((opt) => {
                      const active = opt.code === currency;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => {
                            setCurrency(opt.code);
                            setIsCurrencyMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#E8F3FF] text-[#1063B0] font-semibold'
                              : 'text-[#3c4043] hover:bg-[#f8f9fa]'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#1E90FF] flex-shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* One-tap Mobile Search Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !isMobileSearchOpen;
                setIsMobileMenuOpen(false);
                setIsMobileSearchOpen(next);
                if (next) {
                  prefetchBooksCatalog();
                  setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
                }
              }}
              aria-label="Search books"
              title="Search books"
              className={`sm:hidden w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isMobileSearchOpen
                  ? 'bg-[#E8F3FF] text-[#1E90FF]'
                  : 'text-[#5f6368] hover:bg-[#f1f3f4]'
              }`}
            >
              {isMobileSearchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
            </button>

            {/* Wishlist */}
            <Link
              to="/wishlist"
              className="relative w-10 h-10 flex items-center justify-center rounded-full text-[#5f6368] hover:text-[#202124] hover:bg-[#f1f3f4] transition-colors focus:outline-none cursor-pointer"
              aria-label={`Wishlist with ${wishlistCount} items`}
              title="Your Wishlist"
            >
              <Heart className={`w-5 h-5 ${wishlistCount > 0 ? 'text-[#dc2626] fill-[#dc2626]/15' : ''}`} />
              {wishlistCount > 0 && (
                <span className="absolute top-0.5 right-0.5 bg-[#dc2626] text-white text-[10px] font-semibold rounded-full h-4 min-w-[16px] px-1 flex items-center justify-center">
                  {wishlistCount}
                </span>
              )}
            </Link>

            {/* Cart */}
            <Link
              to="/cart"
              className={`relative w-10 h-10 flex items-center justify-center rounded-full text-[#5f6368] hover:text-[#1E90FF] hover:bg-[#f1f3f4] transition-all focus:outline-none cursor-pointer ${
                cartAnimate ? 'scale-110' : ''
              }`}
              aria-label={`Shopping cart with ${cartCount} items`}
              title="Shopping Cart"
            >
              <ShoppingCart className="w-5 h-5" />
              {cartCount > 0 && (
                <span
                  className={`absolute top-0.5 right-0.5 bg-[#1E90FF] text-white text-[10px] font-semibold rounded-full h-4.5 min-w-[18px] px-1 flex items-center justify-center transition-transform duration-300 ${
                    cartAnimate ? 'scale-125 bg-[#16a34a]' : 'scale-100'
                  }`}
                >
                  {cartCount}
                </span>
              )}
            </Link>

            {/* User Account / Sign In */}
            {user ? (
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  className="relative p-0.5 rounded-full hover:ring-2 hover:ring-[#1E90FF]/40 transition-all cursor-pointer focus:outline-none flex items-center justify-center"
                  aria-expanded={isUserMenuOpen}
                  title={user.fullname || user.email}
                >
                  {user.avatar ? (
                    <img
                      src={user.avatar}
                      alt={user.fullname || 'User profile'}
                      width="36"
                      height="36"
                      className="w-9 h-9 rounded-full object-cover ring-2 ring-[#1E90FF]/30 shadow-xs"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-blue-50 text-[#1E90FF] flex items-center justify-center text-xs font-black ring-2 ring-[#1E90FF]/25 shadow-xs">
                      {(user.fullname || user.email || 'U')[0].toUpperCase()}
                    </div>
                  )}
                </button>

                {/* User Dropdown */}
                {isUserMenuOpen && (
                  <div className="absolute right-0 mt-2 w-60 liquid-glass rounded-2xl p-2 border border-white/80 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
                    <div className="px-3.5 py-2.5 border-b border-slate-100">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <p className="font-bold text-black text-sm truncate">{user.fullname}</p>
                        {isAdmin ? (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-xl bg-black text-white uppercase tracking-wider">
                            Admin
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-xl bg-blue-50 text-[#1E90FF]">
                            Reader
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">{user.email}</p>
                    </div>

                    <div className="space-y-1 mt-1">
                      <Link
                        to="/dashboard"
                        state={{ tab: 'library' }}
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#1E90FF] rounded-xl transition-colors"
                      >
                        <User className="w-4 h-4 text-slate-400" />
                        <span>My Library</span>
                      </Link>

                      <Link
                        to="/dashboard"
                        state={{ tab: 'orders' }}
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#1E90FF] rounded-xl transition-colors"
                      >
                        <FileText className="w-4 h-4 text-slate-400" />
                        <span>Orders &amp; Payments</span>
                      </Link>

                      {isAdmin && (
                        <Link
                          to="/admin"
                          onClick={() => setIsUserMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-[#1E90FF] bg-blue-50/70 hover:bg-blue-100/70 rounded-xl transition-colors"
                        >
                          <ShieldCheck className="w-4 h-4 text-[#1E90FF]" />
                          <span>Admin Dashboard</span>
                        </Link>
                      )}

                      <div className="border-t border-slate-100 my-1" />

                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-[#F40009] hover:bg-red-50 rounded-xl transition-colors cursor-pointer text-left"
                      >
                        <LogOut className="w-4 h-4 text-[#F40009]" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal()}
                aria-label="Sign In"
                title="Sign In"
                className="flex items-center justify-center gap-1.5 p-2.5 sm:px-5 sm:py-2 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs sm:text-sm font-medium shadow-xs transition-all cursor-pointer"
              >
                <User className="w-4 h-4 sm:w-3.5 sm:h-3.5 flex-shrink-0" />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* ── One-Tap Inline Mobile Search Bar (Instant 0ms Autocomplete) ── */}
      {isMobileSearchOpen && (
        <div className="sm:hidden border-t border-[#e8eaed] bg-white px-3 py-2.5 shadow-md">
          <form onSubmit={handleSearchSubmit} className="relative w-full">
            <button
              type="submit"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5f6368]"
              aria-label="Submit search"
            >
              <Search className="w-4 h-4" />
            </button>
            <input
              ref={mobileSearchInputRef}
              type="search"
              enterKeyHint="search"
              value={searchQuery}
              onChange={handleQueryChange}
              onFocus={() => prefetchBooksCatalog()}
              placeholder="Search books, authors, or genres..."
              className="w-full pl-10 pr-9 py-2.5 bg-[#f1f3f4] focus:bg-white border border-transparent focus:border-[#dadce0] rounded-full text-base text-[#202124] placeholder:text-[#5f6368] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5f6368] p-1"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>

          {searchQuery.trim().length >= 2 && (
            <div className="mt-2 bg-white border border-[#dadce0] rounded-2xl p-1.5 space-y-1 max-h-[60vh] overflow-y-auto">
              {suggestions.length > 0 ? (
                <>
                  {suggestions.slice(0, 5).map((book) => (
                    <button
                      key={book.id}
                      type="button"
                      onClick={() => {
                        setIsMobileSearchOpen(false);
                        handleSelectBook(book);
                      }}
                      className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#f1f3f4] text-left cursor-pointer"
                    >
                      <img
                        src={resolveCoverUrl(book.coverImage, 240)}
                        alt={`${book.title} cover`}
                        width="34"
                        height="44"
                        loading="lazy"
                        decoding="async"
                        className="w-8 h-11 object-cover rounded-md bg-[#f8f9fa] flex-shrink-0 border border-[#e2e8f0]"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-[#202124] truncate">{book.title}</p>
                        <p className="text-[11px] text-[#64748b] truncate">
                          {book.author} · <span className="font-semibold text-[#202124]">{formatPrice(book.price)}</span>
                        </p>
                      </div>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleSearchSubmit()}
                    className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-[#1E90FF] hover:bg-blue-50 rounded-xl cursor-pointer"
                  >
                    <span>See all results for &ldquo;{searchQuery}&rdquo;</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : !isSearching ? (
                <p className="px-3 py-2.5 text-xs text-center text-[#64748b]">No direct matches found</p>
              ) : (
                <p className="px-3 py-2.5 text-xs text-center text-[#64748b]">Searching...</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Mobile Menu Dropdown ── */}
      {isMobileMenuOpen && (
        <div className="sm:hidden border-t border-slate-200/80 bg-white/98 backdrop-blur-2xl px-4 py-4 space-y-3.5 shadow-xl animate-in slide-in-from-top-2">
          {/* Mobile Search + Instant Suggestions */}
          <div className="space-y-2">
            <form onSubmit={handleSearchSubmit} className="relative w-full">
              <button
                type="submit"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5f6368]"
                aria-label="Search"
              >
                <Search className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={searchQuery}
                onChange={handleQueryChange}
                onFocus={() => prefetchBooksCatalog()}
                placeholder="Search books, authors, genres..."
                className="w-full pl-10 pr-9 py-2.5 bg-[#f1f3f4] focus:bg-white border border-transparent focus:border-[#dadce0] rounded-full text-xs text-[#202124] placeholder:text-[#5f6368] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5f6368]"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {searchQuery.trim().length >= 2 && suggestions.length > 0 && (
              <div className="bg-white border border-[#dadce0] rounded-2xl p-1.5 space-y-1">
                {suggestions.slice(0, 4).map((book) => (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => handleSelectBook(book)}
                    className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#f1f3f4] text-left cursor-pointer"
                  >
                    <img
                      src={resolveCoverUrl(book.coverImage, 240)}
                      alt={`${book.title} cover`}
                      width="32"
                      height="42"
                      loading="lazy"
                      decoding="async"
                      className="w-8 h-10 object-cover rounded-md bg-[#f8f9fa] flex-shrink-0 border border-[#e2e8f0]"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-[#202124] truncate">{book.title}</p>
                      <p className="text-[11px] text-[#64748b] truncate">
                        {book.author} · <span className="font-semibold text-[#202124]">{formatPrice(book.price)}</span>
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Mobile Region & Currency Selector */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#f8f9fa] border border-[#e8eaed]">
            <div className="flex items-center gap-2 min-w-0">
              <Globe className="w-4 h-4 text-[#1E90FF] flex-shrink-0" />
              <span className="text-xs font-medium text-[#202124] truncate">
                {countryName || 'Region'} {isManualOverride ? '' : '(Auto)'}
              </span>
            </div>
            <select
              aria-label="Select currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="px-2 py-1 rounded-lg border border-[#dadce0] bg-white text-xs font-semibold text-[#202124] focus:outline-none"
            >
              {DISPLAY_CURRENCIES.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.code} ({opt.symbol.trim()})
                </option>
              ))}
            </select>
          </div>

          {/* Quick links */}
          <div className="space-y-1 text-sm font-semibold text-slate-800">
            <Link
              to="/library"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-full transition-all active:bg-[#1E90FF]/60 ${
                isActive('/library')
                  ? 'bg-[#1E90FF]/75 text-white'
                  : 'bg-[#1E90FF] hover:bg-[#167CD9] text-white shadow-xs'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-white" />
                <span className="text-white font-bold">Shop Catalog</span>
              </span>
              <ArrowRight className="w-4 h-4 text-white" />
            </Link>
            <Link
              to="/wishlist"
              onClick={() => setIsMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-white/80 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Heart className={`w-4 h-4 ${wishlistCount > 0 ? 'text-[#F40009] fill-[#F40009]' : 'text-slate-400'}`} />
                <span>Wishlist ({wishlistCount})</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </Link>

            <Link
              to="/cart"
              onClick={() => setIsMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-blue-50/60 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <ShoppingCart className={`w-4 h-4 ${cartCount > 0 ? 'text-[#1E90FF]' : 'text-slate-400'}`} />
                <span className="font-bold text-slate-900">Shopping Cart</span>
              </span>
              <div className="flex items-center gap-2">
                {cartCount > 0 && (
                  <span className="bg-[#1E90FF] text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                    {cartCount}
                  </span>
                )}
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </div>
            </Link>

            {user ? (
              <>
                <Link
                  to="/dashboard"
                  state={{ tab: 'library' }}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-white/80 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <User className="w-4 h-4 text-slate-400" />
                    <span>My Library</span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </Link>
                <Link
                  to="/dashboard"
                  state={{ tab: 'orders' }}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-white/80 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <FileText className="w-4 h-4 text-slate-400" />
                    <span>Orders &amp; Payments</span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </Link>
                {isAdmin && (
                  <Link
                    to="/admin"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-blue-50/70 text-[#1E90FF] font-bold transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-[#1E90FF]" />
                      <span>Admin Dashboard</span>
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#1E90FF]" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="w-full mt-2 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-red-200 bg-red-50/80 text-[#F40009] text-xs font-bold transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-[#F40009]" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  openAuthModal();
                }}
                className="w-full mt-3 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#1E90FF] text-white text-xs font-bold shadow-xs hover:shadow-md transition-all cursor-pointer"
              >
                <User className="w-4 h-4" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      )}
      </div>
    </header>
  );
}
