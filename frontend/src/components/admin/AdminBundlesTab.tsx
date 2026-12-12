import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Package,
  Plus,
  Trash2,
  Edit2,
  Power,
  Sparkles,
  Search,
  RefreshCw,
  Check
} from 'lucide-react';
import Card from '../ui/Card';
import {
  getAdminBundles,
  saveBundle,
  toggleBundle,
  deleteBundle,
  autoGenerateBundles
} from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatPrice } from '../../utils/currency';
import { resolveCoverUrl } from '../../utils/imageUrl';

export default function AdminBundlesTab({ token, books = [] }) {
  const { success, error: toastError } = useToast();

  const [bundles, setBundles] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Editor State
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [discountPercent, setDiscountPercent] = useState(25);
  const [autoPrice, setAutoPrice] = useState(true);
  const [manualPrice, setManualPrice] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [selectedBookIds, setSelectedBookIds] = useState([]);
  const [bookSearch, setBookSearch] = useState('');

  const loadBundles = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const data = await getAdminBundles(token);
      setBundles(Array.isArray(data) ? data : []);
    } catch {
      setBundles([]);
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadBundles();
  }, [loadBundles]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setCategory('');
    setDiscountPercent(25);
    setAutoPrice(true);
    setManualPrice('');
    setIsActive(true);
    setFeatured(false);
    setSelectedBookIds([]);
  };

  const handleEdit = (bundle) => {
    setEditingId(bundle.id);
    setTitle(bundle.title || '');
    setDescription(bundle.description || '');
    setCategory(bundle.category || '');
    setDiscountPercent(bundle.discountPercent || 25);
    setAutoPrice(true);
    setManualPrice(String(bundle.bundlePrice || ''));
    setIsActive(Boolean(bundle.isActive));
    setFeatured(Boolean(bundle.featured));
    setSelectedBookIds(Array.isArray(bundle.bookIds) ? bundle.bookIds : []);
  };

  const toggleBookSelection = (bookId) => {
    setSelectedBookIds((prev) =>
      prev.includes(bookId) ? prev.filter((id) => id !== bookId) : [...prev, bookId]
    );
  };

  const selectedBooksList = useMemo(
    () => books.filter((b) => selectedBookIds.includes(b.id)),
    [books, selectedBookIds]
  );

  const totalIndividualPrice = useMemo(
    () => selectedBooksList.reduce((s, b) => s + (Number(b.price) || 0), 0),
    [selectedBooksList]
  );

  const computedBundlePrice = useMemo(() => {
    if (selectedBooksList.length === 0) return 0;
    const disc = Math.min(70, Math.max(5, Number(discountPercent) || 25));
    return Math.max(30, Math.round(totalIndividualPrice * (1 - disc / 100)));
  }, [selectedBooksList.length, totalIndividualPrice, discountPercent]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      toastError('Please enter a bundle title.');
      return;
    }
    if (selectedBookIds.length < 2) {
      toastError('Please select at least 2 books for a bundle pack.');
      return;
    }

    setIsSaving(true);
    try {
      await saveBundle(
        {
          ...(editingId ? { id: editingId } : {}),
          title: title.trim(),
          description: description.trim(),
          category: category.trim(),
          discountPercent: parseInt(String(discountPercent), 10) || 25,
          autoPrice,
          ...(autoPrice ? {} : { bundlePrice: parseInt(String(manualPrice), 10) || computedBundlePrice }),
          isActive,
          featured,
          bookIds: selectedBookIds,
        },
        token
      );
      success(editingId ? 'Bundle pack updated!' : 'Bundle pack created & published!');
      resetForm();
      await loadBundles();
    } catch (err) {
      toastError(err.message || 'Failed to save bundle pack');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggle = async (id) => {
    try {
      await toggleBundle(id, token);
      success('Bundle status updated.');
      await loadBundles();
    } catch (err) {
      toastError(err.message || 'Failed to toggle bundle');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this bundle pack?')) return;
    try {
      await deleteBundle(id, token);
      success('Bundle pack deleted.');
      if (editingId === id) resetForm();
      await loadBundles();
    } catch (err) {
      toastError(err.message || 'Failed to delete bundle');
    }
  };

  const handleAutoGenerate = async () => {
    setIsGenerating(true);
    try {
      const res = await autoGenerateBundles(token);
      success(res.message || 'Generated smart bundle packs.');
      await loadBundles();
    } catch (err) {
      toastError(err.message || 'Failed to auto-generate bundles');
    } finally {
      setIsGenerating(false);
    }
  };

  const filteredBooks = useMemo(() => {
    if (!bookSearch.trim()) return books;
    const q = bookSearch.toLowerCase();
    return books.filter(
      (b) =>
        b.title?.toLowerCase().includes(q) ||
        b.author?.toLowerCase().includes(q) ||
        b.category?.toLowerCase().includes(q)
    );
  }, [books, bookSearch]);

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header Bar */}
      <Card className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#1E90FF] flex items-center justify-center border border-blue-100">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Bundle Pack Sales Manager
            </h3>
            <p className="text-xs text-slate-500">
              Combine multiple books into discounted packs — unlocks every included book automatically on M-Pesa payment.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAutoGenerate}
          disabled={isGenerating}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E90FF] hover:bg-[#167CD9] text-white text-xs font-bold cursor-pointer transition-all disabled:opacity-60 self-start sm:self-auto"
        >
          <Sparkles className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
          <span>{isGenerating ? 'Generating...' : 'Auto-Generate Smart Bundles'}</span>
        </button>
      </Card>

      {/* Existing Bundles List */}
      <Card className="bg-white border border-slate-200/90 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
          <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
            Active &amp; Saved Bundles ({bundles.length})
          </h4>
          <button
            type="button"
            onClick={loadBundles}
            className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {isLoading ? (
          <div className="py-8 text-center text-xs text-slate-400">Loading bundle packs...</div>
        ) : bundles.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No bundle packs created yet. Use &quot;Auto-Generate Smart Bundles&quot; or create one below.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {bundles.map((bnd) => (
              <div
                key={bnd.id}
                className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                  bnd.isActive ? 'border-slate-200 bg-white' : 'border-slate-200/60 bg-slate-50 opacity-70'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#1E90FF] text-[10px] font-bold">
                      {bnd.category}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        bnd.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {bnd.isActive ? 'Active' : 'Paused'}
                    </span>
                  </div>

                  <h5 className="text-sm font-bold text-slate-900">{bnd.title}</h5>
                  <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{bnd.description}</p>

                  <div className="mt-2.5 flex items-baseline gap-2">
                    <span className="text-base font-extrabold text-slate-900">
                      {formatPrice(bnd.bundlePrice)}
                    </span>
                    <span className="text-xs text-slate-400 line-through">
                      {formatPrice(bnd.totalIndividualPrice)}
                    </span>
                    <span className="text-[10px] font-bold text-[#F40009]">
                      -{bnd.discountPercent}%
                    </span>
                  </div>

                  <ul className="mt-2 space-y-0.5 text-[11px] text-slate-600">
                    {(bnd.books || []).map((bk) => (
                      <li key={bk.id} className="truncate">• {bk.title}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggle(bnd.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 cursor-pointer"
                    title={bnd.isActive ? 'Pause bundle' : 'Activate bundle'}
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(bnd)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-[#1E90FF] hover:bg-blue-50 cursor-pointer"
                    title="Edit bundle"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(bnd.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Delete bundle"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Create / Edit Bundle Form */}
      <Card className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#1E90FF]" />
              <span>{editingId ? 'Edit Bundle Pack' : 'Create New Bundle Pack'}</span>
            </h4>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Bundle Title *</label>
              <input
                type="text"
                required
                placeholder="e.g. Wealth & Mindset Starter Pack"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Bundle Discount (%) *</label>
              <input
                type="number"
                min="5"
                max="70"
                required
                value={discountPercent}
                onChange={(e) => setDiscountPercent(Number(e.target.value))}
                className="w-full px-3.5 py-2 border border-slate-200 rounded-lg text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
              <input
                type="text"
                placeholder="Short summary of what readers gain from this bundle..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Category Label</label>
              <input
                type="text"
                placeholder="Auto from books if blank"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1E90FF]/20"
              />
            </div>
          </div>

          {/* Book Picker */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Select Books ({selectedBookIds.length} selected · Combined {formatPrice(totalIndividualPrice)})
              </span>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search books..."
                  value={bookSearch}
                  onChange={(e) => setBookSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none"
                />
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto space-y-1 pr-1 divide-y divide-slate-100">
              {filteredBooks.map((b) => {
                const isSelected = selectedBookIds.includes(b.id);
                return (
                  <div
                    key={b.id}
                    onClick={() => toggleBookSelection(b.id)}
                    className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50' : 'hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border flex-shrink-0 ${
                          isSelected
                            ? 'bg-[#1E90FF] border-[#1E90FF] text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <div className="w-7 h-9 rounded bg-slate-200 overflow-hidden flex-shrink-0">
                        {b.coverImage && (
                          <img src={resolveCoverUrl(b.coverImage)} alt={b.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">{b.title}</p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {b.category} · by {b.author}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-700 ml-2 flex-shrink-0">
                      {formatPrice(b.price)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pricing & Toggles */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={autoPrice}
                  onChange={(e) => setAutoPrice(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1E90FF]"
                />
                <span>Auto Bundle Price ({formatPrice(computedBundlePrice)})</span>
              </label>

              {!autoPrice && (
                <input
                  type="number"
                  min="10"
                  placeholder="Custom price"
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                  className="w-32 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold"
                />
              )}

              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1E90FF]"
                />
                <span>Active</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl bg-black hover:bg-zinc-800 text-white text-xs sm:text-sm font-bold cursor-pointer transition-all disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : editingId ? 'Update Bundle Pack' : 'Publish Bundle Pack'}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
