import { Link } from 'react-router-dom';
import {
  User,
  Pencil,
  Save,
  BookOpen,
  Heart,
  ArrowRight,
  Globe,
  ShieldCheck,
  Mail,
  CheckCircle2,
  Image as ImageIcon,
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { resolveCoverUrl, DEFAULT_BOOK_COVER } from '../../utils/imageUrl';

export default function UserProfileTab({
  user,
  isAdmin,
  isEditingProfile,
  setIsEditingProfile,
  editName,
  setEditName,
  editAvatar,
  setEditAvatar,
  isSavingProfile,
  handleSaveProfile,
  handleStartEdit,
  profileStatusMsg,
  profileErrorMsg,
  purchasedBooks = [],
  favoriteBooks = [],
  onOpenLibrary,
  onOpenFavorites,
}: any) {
  const { currency, countryName } = useCurrency();
  const displayName = user.fullname || user.displayName || user.email?.split('@')[0] || 'Reader';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fadeIn">
      {/* ── Left: Account Identity & Profile Editor ── */}
      <div className="lg:col-span-8 bg-white border border-[#e2e8f0] rounded-3xl p-6 sm:p-7 shadow-xs">
        <div className="flex items-center justify-between gap-3 pb-5 mb-5 border-b border-[#f1f5f9]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E8F3FF] text-[#1E90FF] flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#202124] font-display">
                Personal Details
              </h2>
              <p className="text-xs text-[#64748b]">
                Manage your display name and profile photo
              </p>
            </div>
          </div>

          {!isEditingProfile && (
            <button
              type="button"
              onClick={handleStartEdit}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#dadce0] bg-white hover:bg-[#f8f9fa] hover:border-[#1E90FF] text-xs font-semibold text-[#202124] hover:text-[#1E90FF] transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </button>
          )}
        </div>

        {isEditingProfile ? (
          <form onSubmit={handleSaveProfile} className="space-y-5">
            {profileErrorMsg && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-[#F40009] text-xs font-semibold">
                {profileErrorMsg}
              </div>
            )}
            {profileStatusMsg && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{profileStatusMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#3c4043] mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-4 py-2.5 text-sm bg-[#f8f9fa] border border-[#dadce0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20 focus:border-[#1E90FF] transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3c4043] mb-1.5">
                  Avatar Image URL <span className="text-[#94a3b8] font-normal">(optional)</span>
                </label>
                <input
                  type="url"
                  placeholder="https://example.com/photo.jpg"
                  value={editAvatar}
                  onChange={(e) => setEditAvatar(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm bg-[#f8f9fa] border border-[#dadce0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20 focus:border-[#1E90FF] transition-all"
                />
              </div>
            </div>

            {/* Live Avatar Preview */}
            <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#f8f9fa] border border-[#e2e8f0]">
              {editAvatar ? (
                <img
                  src={editAvatar}
                  alt="Avatar preview"
                  className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-sm ring-2 ring-[#1E90FF]/25"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#1E90FF] to-[#1063B0] text-white font-bold text-xl flex items-center justify-center shadow-sm">
                  {editName?.[0]?.toUpperCase() || displayName[0]?.toUpperCase() || 'U'}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#202124] truncate">
                  {editName.trim() || displayName}
                </p>
                <p className="text-xs text-[#64748b] flex items-center gap-1 mt-0.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#94a3b8]" />
                  <span>Live profile preview</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isSavingProfile}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingProfile ? 'Saving...' : 'Save Changes'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditingProfile(false);
                  setEditName(user.fullname || '');
                  setEditAvatar(user.avatar || '');
                }}
                className="px-5 py-2.5 rounded-full border border-[#dadce0] text-xs sm:text-sm font-semibold text-[#5f6368] hover:bg-[#f1f3f4] transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-[#f8f9fa] border border-[#eef2f6]">
              <span className="text-[11px] font-semibold text-[#64748b] uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                <User className="w-3.5 h-3.5 text-[#1E90FF]" />
                Display Name
              </span>
              <p className="text-sm font-bold text-[#202124]">{displayName}</p>
            </div>

            <div className="p-4 rounded-2xl bg-[#f8f9fa] border border-[#eef2f6]">
              <span className="text-[11px] font-semibold text-[#64748b] uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                <Mail className="w-3.5 h-3.5 text-[#1E90FF]" />
                Email Address
              </span>
              <p className="text-sm font-semibold text-[#202124] truncate">{user.email}</p>
            </div>

            <div className="p-4 rounded-2xl bg-[#f8f9fa] border border-[#eef2f6]">
              <span className="text-[11px] font-semibold text-[#64748b] uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1E90FF]" />
                Account Role
              </span>
              <p className="text-sm font-bold text-[#202124]">
                {isAdmin ? 'Platform Administrator' : 'Verified Reader'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#f8f9fa] border border-[#eef2f6]">
              <span className="text-[11px] font-semibold text-[#64748b] uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                <Globe className="w-3.5 h-3.5 text-[#1E90FF]" />
                Storefront Currency
              </span>
              <p className="text-sm font-bold text-[#202124]">
                {currency} {countryName ? `· ${countryName}` : ''}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ── Right: Reader Quick Access Shelf ── */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white border border-[#e2e8f0] rounded-3xl p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-[#202124] font-display">
              Your Reading Shelf
            </h3>
            <span className="text-xs font-semibold text-[#1E90FF] bg-[#E8F3FF] px-2.5 py-0.5 rounded-full">
              {purchasedBooks.length} {purchasedBooks.length === 1 ? 'book' : 'books'}
            </span>
          </div>

          {purchasedBooks.length > 0 ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                {purchasedBooks.slice(0, 3).map((b: any) => (
                  <img
                    key={b.id}
                    src={resolveCoverUrl(b.coverImage, 240)}
                    alt={b.title}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_BOOK_COVER;
                    }}
                    className="w-14 aspect-[3/4] object-cover rounded-xl border border-[#e2e8f0] shadow-xs"
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={onOpenLibrary}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Open My Library</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[#64748b] leading-relaxed">
                Books you purchase unlock instantly as high-resolution PDFs right here.
              </p>
              <Link
                to="/library"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs font-semibold transition-colors"
              >
                <span>Explore Store</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-3xl p-5 shadow-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-red-50 text-[#F40009] flex items-center justify-center flex-shrink-0">
              <Heart className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#202124] font-display">Saved Titles</p>
              <p className="text-xs text-[#64748b]">
                {favoriteBooks.length} {favoriteBooks.length === 1 ? 'book' : 'books'} in wishlist
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenFavorites}
            className="px-3.5 py-2 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-xs font-semibold text-[#202124] transition-colors cursor-pointer flex-shrink-0"
          >
            View
          </button>
        </div>
      </div>
    </div>
  );
}
