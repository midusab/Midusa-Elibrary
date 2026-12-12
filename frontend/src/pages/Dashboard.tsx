import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LogOut,
  Layers,
  Lock,
  User,
  Shield,
  Mail,
  CheckCircle2,
  BookOpen,
  Heart,
  Receipt,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
import SEO from '../components/seo/SEO';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useWishlist } from '../context/WishlistContext';
import { getBooks, createBook, getUserOrders, getUserPurchases, uploadPdf } from '../services/api';
import { useCategories } from '../context/CategoryContext';

// Modular Dashboard Tab Components
import UserProfileTab from '../components/dashboard/UserProfileTab';
import UserLibraryTab from '../components/dashboard/UserLibraryTab';
import UserFavoritesTab from '../components/dashboard/UserFavoritesTab';
import UserOrdersTab from '../components/dashboard/UserOrdersTab';
import UserAdminTab from '../components/dashboard/UserAdminTab';

export default function Dashboard({ initialTab }: { initialTab?: string } = {}) {
  const { user, logout, updateProfile, isAdmin, openAuthModal } = useAuth();
  const { categories } = useCategories();
  const { wishlist } = useWishlist();
  const { success, error } = useToast();
  const location = useLocation();

  const queryTab = new URLSearchParams(location.search).get('tab');
  const [activeTab, setActiveTab] = useState(
    initialTab || queryTab || (location.state as any)?.tab || 'profile'
  );
  const [books, setBooks] = useState<any[]>([]);
  const [userOrders, setUserOrders] = useState<any[]>([]);
  const [purchasedBooks, setPurchasedBooks] = useState<any[]>([]);
  const [isLoadingBooks, setIsLoadingBooks] = useState(true);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync tab when query param changes (e.g. clicking My Library from navbar)
  useEffect(() => {
    const nextQueryTab = new URLSearchParams(location.search).get('tab');
    if (nextQueryTab) {
      setActiveTab(nextQueryTab);
    } else if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [location.search, initialTab]);

  // Profile Edit State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editName, setEditName] = useState((user as any)?.fullname || '');
  const [editAvatar, setEditAvatar] = useState((user as any)?.avatar || '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileStatusMsg, setProfileStatusMsg] = useState('');
  const [profileErrorMsg, setProfileErrorMsg] = useState('');

  // New book state for real-time backend manipulation
  const [newBook, setNewBook] = useState({
    title: '',
    author: '',
    category: '',
    price: '',
    description: '',
    coverImage: '',
    pdfUrl: '',
  });
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const effectiveCategory = newBook.category || categories[0]?.name || '';

  const handleStartEdit = () => {
    setEditName((user as any)?.fullname || '');
    setEditAvatar((user as any)?.avatar || '');
    setIsEditingProfile(true);
  };

  useEffect(() => {
    let isMounted = true;
    async function fetchCatalog() {
      setIsLoadingBooks(true);
      try {
        const res = await getBooks();
        if (isMounted) {
          setBooks(Array.isArray(res?.books) ? res.books : []);
        }
      } catch (err) {
        console.error('Error fetching catalog in dashboard:', err);
        if (isMounted) setBooks([]);
      } finally {
        if (isMounted) setIsLoadingBooks(false);
      }
    }
    fetchCatalog();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    async function fetchUserData() {
      if (!user?.token) {
        setUserOrders([]);
        setPurchasedBooks([]);
        return;
      }
      setIsLoadingOrders(true);
      try {
        const [ordersRes, purchasesRes] = await Promise.all([
          getUserOrders(user.token).catch(() => []),
          getUserPurchases(user.token).catch(() => []),
        ]);

        if (isMounted) {
          const ordersList = (Array.isArray(ordersRes) ? ordersRes : []).filter((o: any) => {
            const s = String(o?.status || '').toLowerCase();
            return s === 'completed' || s === 'success' || s === 'paid';
          });
          setUserOrders(ordersList);

          const verifiedBooks = (Array.isArray(purchasesRes) ? purchasesRes : []).filter(
            (p: any) => Boolean(p && p.id && p.pdfUrl)
          );
          setPurchasedBooks(verifiedBooks);
        }
      } catch (err) {
        console.error('Error fetching user orders and purchases:', err);
      } finally {
        if (isMounted) setIsLoadingOrders(false);
      }
    }
    fetchUserData();
    return () => {
      isMounted = false;
    };
  }, [user]);

  const safeBooks = Array.isArray(books) ? books : [];

  const handleLogout = async () => {
    await logout();
    success('You have signed out successfully.');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileStatusMsg('');
    setProfileErrorMsg('');

    if (!editName.trim()) {
      setProfileErrorMsg('Full name cannot be blank.');
      return;
    }

    setIsSavingProfile(true);
    try {
      await updateProfile({
        fullname: editName.trim(),
        avatar: editAvatar.trim(),
      });
      setProfileStatusMsg('Profile updated successfully!');
      setTimeout(() => {
        setIsEditingProfile(false);
        setProfileStatusMsg('');
      }, 1500);
    } catch (err: any) {
      setProfileErrorMsg(err.message || 'Failed to update profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBook.title.trim() || !newBook.author.trim() || !newBook.price) {
      error('Please provide book title, author, and price in KSh');
      return;
    }

    const cleanTitle = newBook.title.trim().toLowerCase();
    const existingDuplicate = books.find((b) => b.title?.trim().toLowerCase() === cleanTitle);
    if (existingDuplicate) {
      error(`A book titled "${newBook.title.trim()}" already exists in the library catalog.`);
      return;
    }

    if (!pdfFile && !newBook.pdfUrl) {
      error('Please upload a PDF file for this book.');
      return;
    }

    setIsSubmitting(true);
    try {
      let pdfUrl = newBook.pdfUrl;

      if (pdfFile) {
        setIsUploadingPdf(true);
        setUploadProgress(0);
        try {
          pdfUrl = await uploadPdf(pdfFile, user?.token, (pct) => setUploadProgress(pct));
        } finally {
          setIsUploadingPdf(false);
          setUploadProgress(0);
        }
      }

      const defaultCover =
        'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=90&w=960';
      await createBook(
        {
          ...newBook,
          category: effectiveCategory,
          coverImage: newBook.coverImage?.trim() || defaultCover,
          pdfUrl,
          price: parseFloat(newBook.price),
        },
        user?.token
      );
      success('Book added to database successfully!');
      const res = await getBooks();
      setBooks(Array.isArray(res?.books) ? res.books : []);
      setNewBook({
        title: '',
        author: '',
        category: '',
        price: '',
        description: '',
        coverImage: '',
        pdfUrl: '',
      });
      setPdfFile(null);
    } catch (_err: any) {
      const raw = _err.message || '';
      const lower = raw.toLowerCase();
      let userFriendly = raw || 'Failed to add book. Please try again.';
      if (lower.includes('duplicate') || lower.includes('already exists')) {
        userFriendly = `A book titled "${newBook.title.trim()}" already exists.`;
      } else if (lower.includes('401') || lower.includes('token') || lower.includes('session')) {
        userFriendly = 'Your session has expired. Please sign in again.';
      } else if (lower.includes('403') || lower.includes('forbidden') || lower.includes('administrator')) {
        userFriendly = 'Administrator privileges required to add books.';
      } else if (lower.includes('size') || lower.includes('150 mb')) {
        userFriendly = 'The PDF file is too large. Maximum size allowed is 150 MB.';
      }
      error(userFriendly);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-[75vh] bg-[#f8f9fa] flex items-center justify-center p-4">
        <SEO title="Sign In Required | MidusaElibrary" noindex={true} />
        <div className="p-8 text-center max-w-sm w-full bg-white border border-[#e2e8f0] rounded-3xl shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-[#E8F3FF] text-[#1E90FF] flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#202124] font-display mb-1.5">
            Sign in to your library
          </h1>
          <p className="text-xs text-[#64748b] mb-6 leading-relaxed">
            Access your profile, purchased PDFs, wishlist, and order receipts in one place.
          </p>
          <button
            type="button"
            onClick={() => openAuthModal({ redirectPath: '/dashboard' })}
            className="w-full py-3 px-5 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-sm font-semibold transition-colors cursor-pointer shadow-sm"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const favoriteBooks = wishlist || [];
  const avatarSrc = (user as any)?.avatar || user.photoURL || '';
  const displayName = user.fullname || user.displayName || user.email?.split('@')[0] || 'Reader';

  const tabs = [
    { id: 'profile', label: 'Profile', icon: User, count: null },
    { id: 'library', label: 'My Library', icon: BookOpen, count: purchasedBooks.length },
    { id: 'favorites', label: 'Saved', icon: Heart, count: favoriteBooks.length },
    { id: 'orders', label: 'Orders', icon: Receipt, count: userOrders.length },
    ...(isAdmin
      ? [{ id: 'backend-admin', label: 'Catalog', icon: Layers, count: null }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-[#f8f9fa] pb-16">
      <SEO title={`${displayName} | MidusaElibrary`} noindex={true} />

      {/* ── Sleek Dark Cinematic Profile Header Band ── */}
      <div className="relative bg-[#090b10] text-white overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-24 w-96 h-96 rounded-full opacity-25 blur-3xl pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(30,144,255,0.6) 0%, rgba(30,144,255,0.08) 60%, transparent 80%)',
          }}
        />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10 pb-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            {/* Avatar & Identity */}
            <div className="flex items-center gap-4 sm:gap-5 min-w-0">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={displayName}
                  width={72}
                  height={72}
                  className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full object-cover ring-2 ring-white/25 shadow-lg flex-shrink-0"
                />
              ) : (
                <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full bg-gradient-to-br from-[#1E90FF] to-[#1063B0] text-white font-extrabold text-2xl sm:text-3xl flex items-center justify-center ring-2 ring-white/25 shadow-lg flex-shrink-0 font-display">
                  {displayName[0]?.toUpperCase() || 'U'}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight truncate font-display">
                    {displayName}
                  </h1>
                  {isAdmin ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#1E90FF] text-white">
                      <Shield className="w-3 h-3" />
                      Admin
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
                      <CheckCircle2 className="w-3 h-3" />
                      Verified Reader
                    </span>
                  )}
                </div>

                <p className="text-xs sm:text-sm text-slate-300 flex items-center gap-1.5 truncate">
                  <Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  <span className="truncate">{user.email}</span>
                </p>
              </div>
            </div>

            {/* Header Actions */}
            <div className="flex items-center gap-2.5 flex-wrap">
              {isAdmin && (
                <Link
                  to="/admin"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs sm:text-sm font-semibold transition-colors shadow-sm"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Admin Portal</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-[#F40009]" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Inline Reader Metrics Strip */}
          <div className="mt-6 pt-5 border-t border-white/10 grid grid-cols-3 gap-3 sm:gap-5 max-w-xl">
            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className="text-left p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
            >
              <p className="text-[11px] text-slate-400 font-medium">My Books</p>
              <p className="text-lg sm:text-xl font-extrabold text-white font-display mt-0.5">
                {purchasedBooks.length}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('favorites')}
              className="text-left p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
            >
              <p className="text-[11px] text-slate-400 font-medium">Saved</p>
              <p className="text-lg sm:text-xl font-extrabold text-white font-display mt-0.5">
                {favoriteBooks.length}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className="text-left p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
            >
              <p className="text-[11px] text-slate-400 font-medium">Orders</p>
              <p className="text-lg sm:text-xl font-extrabold text-white font-display mt-0.5">
                {userOrders.length}
              </p>
            </button>
          </div>
        </div>
      </div>

      {/* ── Main Content Container ── */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-4 relative z-10">
        {/* Modern Segmented Pill Navigation */}
        <div
          className="bg-white border border-[#e2e8f0] rounded-2xl p-1.5 shadow-sm mb-6 flex items-center gap-1 overflow-x-auto scrollbar-none"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#090b10] text-white shadow-xs'
                    : 'text-[#5f6368] hover:text-[#202124] hover:bg-[#f1f3f4]'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#1E90FF]' : ''}`} />
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active ? 'bg-white/15 text-white' : 'bg-[#f1f3f4] text-[#5f6368]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}

          <Link
            to="/library"
            className="ml-auto hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#1E90FF] hover:bg-[#E8F3FF] transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Browse Store</span>
          </Link>
        </div>

        {/* Active Tab View */}
        {activeTab === 'profile' && (
          <UserProfileTab
            user={user}
            isAdmin={isAdmin}
            isEditingProfile={isEditingProfile}
            setIsEditingProfile={setIsEditingProfile}
            editName={editName}
            setEditName={setEditName}
            editAvatar={editAvatar}
            setEditAvatar={setEditAvatar}
            isSavingProfile={isSavingProfile}
            handleSaveProfile={handleSaveProfile}
            handleStartEdit={handleStartEdit}
            profileStatusMsg={profileStatusMsg}
            profileErrorMsg={profileErrorMsg}
            purchasedBooks={purchasedBooks}
            favoriteBooks={favoriteBooks}
            onOpenLibrary={() => setActiveTab('library')}
            onOpenFavorites={() => setActiveTab('favorites')}
          />
        )}

        {activeTab === 'library' && (
          <UserLibraryTab
            isLoadingOrders={isLoadingOrders}
            purchasedBooks={purchasedBooks}
            onReadNow={(book: any) => {
              if (book.pdfUrl) window.open(book.pdfUrl, '_blank');
            }}
          />
        )}

        {activeTab === 'favorites' && (
          <UserFavoritesTab
            isLoadingBooks={isLoadingBooks}
            favoriteBooks={favoriteBooks}
          />
        )}

        {activeTab === 'orders' && (
          <UserOrdersTab
            orders={userOrders}
            isLoading={isLoadingOrders}
            user={user}
            onOrderDeleted={(deletedId) =>
              setUserOrders((prev) => prev.filter((o) => o.id !== deletedId))
            }
          />
        )}

        {activeTab === 'backend-admin' && isAdmin && (
          <UserAdminTab
            handleCreateBook={handleCreateBook}
            newBook={newBook}
            setNewBook={setNewBook}
            effectiveCategory={effectiveCategory}
            categories={categories}
            pdfFile={pdfFile}
            setPdfFile={setPdfFile}
            isUploadingPdf={isUploadingPdf}
            uploadProgress={uploadProgress}
            isSubmitting={isSubmitting}
            safeBooks={safeBooks}
            isLoadingBooks={isLoadingBooks}
          />
        )}
      </div>
    </div>
  );
}
