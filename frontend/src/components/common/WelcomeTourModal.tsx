import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Search,
  Smartphone,
  BookOpen,
  X,
  ArrowRight,
  ArrowLeft,
  Check,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const TOUR_STORAGE_PREFIX = 'midusa_welcome_tour_v1_';

interface TourStep {
  title: string;
  subtitle: string;
  description: string;
  tip: string;
  icon: typeof Sparkles;
  accentBg: string;
  accentColor: string;
}

function getTourStorageKey(user: { email?: string; id?: string; uid?: string } | null): string | null {
  if (!user) return null;
  const identifier = (user.email || user.id || user.uid || '').trim().toLowerCase();
  return identifier ? `${TOUR_STORAGE_PREFIX}${identifier}` : null;
}

function getFirstName(user: { fullname?: string; displayName?: string; email?: string } | null): string {
  const full = (user?.fullname || user?.displayName || '').trim();
  if (full) return full.split(/\s+/)[0];
  if (user?.email) return user.email.split('@')[0];
  return 'Reader';
}

export default function WelcomeTourModal() {
  const { user, loading } = useAuth();
  const { success } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const storageKey = getTourStorageKey(user);
  const firstName = getFirstName(user);

  // Trigger automatically once on first sign-in for non-admin routes
  useEffect(() => {
    if (loading || !user || !storageKey) return;
    if (location.pathname.startsWith('/admin')) return;

    try {
      const seen = localStorage.getItem(storageKey);
      if (!seen) {
        const timer = setTimeout(() => {
          setStepIndex(0);
          setIsOpen(true);
        }, 450);
        return () => clearTimeout(timer);
      }
    } catch {
      // Ignore storage access errors in private browsing
    }
  }, [user, loading, storageKey, location.pathname]);

  // Allow manual replay via custom event (`window.dispatchEvent(new Event('midusa:open-tour'))`)
  useEffect(() => {
    const handleManualOpen = () => {
      setStepIndex(0);
      setIsOpen(true);
    };
    window.addEventListener('midusa:open-tour', handleManualOpen);
    return () => window.removeEventListener('midusa:open-tour', handleManualOpen);
  }, []);

  const markTourSeen = useCallback(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, new Date().toISOString());
    } catch {
      // Ignore quota errors
    }
  }, [storageKey]);

  const handleClose = useCallback(() => {
    markTourSeen();
    setIsOpen(false);
  }, [markTourSeen]);

  const handleFinish = useCallback(() => {
    markTourSeen();
    setIsOpen(false);
    success(`Welcome to MidusaElibrary, ${firstName}!`);
    if (location.pathname === '/' || location.pathname === '/login') {
      navigate('/library');
    }
  }, [markTourSeen, success, firstName, location.pathname, navigate]);

  // Keyboard support: Escape to dismiss, ArrowRight/ArrowLeft to step
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === 'ArrowRight') {
        setStepIndex((prev) => Math.min(3, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  const steps: TourStep[] = [
    {
      title: `Welcome, ${firstName}`,
      subtitle: 'Quick 30-second tour',
      description:
        'MidusaElibrary gives you instant access to bestselling PDF eBooks in Finance, Psychology, Self-Development, and Faith — all priced between KSh 80 and KSh 105.',
      tip: 'Every purchase includes lifetime access in your account.',
      icon: Sparkles,
      accentBg: 'bg-[#E8F3FF]',
      accentColor: 'text-[#1E90FF]',
    },
    {
      title: 'Find any book in milliseconds',
      subtitle: 'Smart search & Shop catalog',
      description:
        'Use the top search bar to find titles, authors, or genres instantly — even with typos. Tap Shop anytime to filter by category or price.',
      tip: 'Shortcut: press "/" on your keyboard to jump straight to search.',
      icon: Search,
      accentBg: 'bg-[#E8F3FF]',
      accentColor: 'text-[#1E90FF]',
    },
    {
      title: 'Instant M-PESA checkout',
      subtitle: 'Fast, secure Lipa Na M-PESA',
      description:
        'Tap the + icon on any book card to add it to your cart. At checkout, enter your Safaricom number and approve the M-PESA PIN prompt — no cards needed.',
      tip: 'Prices are always verified live before you confirm payment.',
      icon: Smartphone,
      accentBg: 'bg-[#16a34a]/12',
      accentColor: 'text-[#16a34a]',
    },
    {
      title: 'Read & download anytime',
      subtitle: 'Your personal digital library',
      description:
        'The moment M-PESA confirms your payment, your PDF unlocks immediately and stays saved under My Library in your profile menu.',
      tip: 'You can also save favourites to your Wishlist for later.',
      icon: BookOpen,
      accentBg: 'bg-[#E8F3FF]',
      accentColor: 'text-[#1E90FF]',
    },
  ];

  if (typeof document === 'undefined') return null;

  const current = steps[stepIndex] || steps[0];
  const Icon = current.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[9998] flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="welcome-tour-title"
        >
          {/* Calm Material 3 Scrim */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="fixed inset-0 bg-black/45"
            aria-hidden="true"
          />

          {/* Material 3 Dialog Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="relative w-full max-w-md bg-white rounded-3xl border border-[#dadce0] shadow-[0_12px_36px_rgba(60,64,67,0.24)] p-6 sm:p-7 z-10 overflow-hidden"
          >
            {/* Top Bar: Step Count + Close */}
            <div className="flex items-center justify-between mb-5">
              <span className="text-xs font-medium text-[#64748b]">
                Step {stepIndex + 1} of {steps.length}
              </span>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Skip tour"
                className="p-1.5 rounded-full text-[#5f6368] hover:text-[#202124] hover:bg-[#f1f3f4] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Animated Step Content */}
            <AnimatePresence mode="wait">
              <motion.div
                key={stepIndex}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
              >
                <div
                  className={`w-12 h-12 rounded-2xl ${current.accentBg} ${current.accentColor} flex items-center justify-center mb-4`}
                >
                  <Icon className="w-6 h-6" />
                </div>

                <p className="text-xs font-semibold text-[#1E90FF] mb-1">
                  {current.subtitle}
                </p>

                <h2
                  id="welcome-tour-title"
                  className="text-xl sm:text-2xl font-bold text-[#202124] tracking-tight mb-2.5 font-display"
                >
                  {current.title}
                </h2>

                <p className="text-sm text-[#5f6368] leading-relaxed mb-4">
                  {current.description}
                </p>

                <div className="px-3.5 py-2.5 rounded-xl bg-[#f8f9fa] border border-[#e8eaed] text-xs text-[#3c4043] flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#16a34a] flex-shrink-0" />
                  <span>{current.tip}</span>
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Footer: Progress Dots + Actions */}
            <div className="mt-7 pt-4 border-t border-[#e8eaed] flex items-center justify-between gap-3">
              {/* Material 3 Progress Indicators */}
              <div className="flex items-center gap-1.5">
                {steps.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setStepIndex(idx)}
                    aria-label={`Go to step ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                      idx === stepIndex
                        ? 'w-6 bg-[#1E90FF]'
                        : idx < stepIndex
                        ? 'w-2 bg-[#1E90FF]/45'
                        : 'w-2 bg-[#dadce0]'
                    }`}
                  />
                ))}
              </div>

              {/* Navigation Buttons */}
              <div className="flex items-center gap-2">
                {isFirst ? (
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium text-[#5f6368] hover:text-[#202124] hover:bg-[#f1f3f4] transition-colors cursor-pointer"
                  >
                    Skip
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium text-[#5f6368] hover:text-[#202124] hover:bg-[#f1f3f4] transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                )}

                {isLast ? (
                  <button
                    type="button"
                    onClick={handleFinish}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold bg-[#1E90FF] hover:bg-[#167CD9] text-white transition-colors cursor-pointer active:scale-[0.98]"
                  >
                    <span>Explore books</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStepIndex((prev) => Math.min(steps.length - 1, prev + 1))}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold bg-[#1E90FF] hover:bg-[#167CD9] text-white transition-colors cursor-pointer active:scale-[0.98]"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
