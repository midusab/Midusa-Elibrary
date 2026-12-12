import {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  useEffect,
  type ReactNode,
} from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  action?: ToastAction;
}

export interface AddToastOptions {
  type?: ToastType;
  message: string;
  duration?: number;
  action?: ToastAction;
}

export interface ToastContextValue {
  addToast: (options: AddToastOptions) => string;
  removeToast: (id: string) => void;
  success: (message: string, arg2?: number | string | ToastAction, arg3?: number) => string;
  error: (message: string, arg2?: number | string | ToastAction, arg3?: number) => string;
  warning: (message: string, arg2?: number | string | ToastAction, arg3?: number) => string;
  info: (message: string, arg2?: number | string | ToastAction, arg3?: number) => string;
}

const ToastContext = createContext<ToastContextValue | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = (): ToastContextValue => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

/** Keep Google snackbar copy concise and clean */
function formatShortMessage(raw: unknown): string {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return 'Done';
  return text.length > 110 ? `${text.slice(0, 107).trimEnd()}…` : text;
}

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [activeToast, setActiveToast] = useState<ToastItem | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const removeToast = useCallback(
    (id?: string) => {
      clearTimer();
      setActiveToast((prev) => (!id || prev?.id === id ? null : prev));
    },
    [clearTimer]
  );

  useEffect(() => clearTimer, [clearTimer]);

  const addToast = useCallback(
    ({ type = 'info', message, duration, action }: AddToastOptions): string => {
      clearTimer();
      const id = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
      const defaultDuration = type === 'error' ? 4500 : 3000;
      const ttl = typeof duration === 'number' && duration > 0 ? duration : defaultDuration;

      const nextToast: ToastItem = {
        id,
        type,
        message: formatShortMessage(message),
        action,
      };

      setActiveToast(nextToast);

      timerRef.current = setTimeout(() => {
        setActiveToast((curr) => (curr?.id === id ? null : curr));
        timerRef.current = null;
      }, ttl);

      return id;
    },
    [clearTimer]
  );

  const normalizeParams = (
    message: string,
    arg2?: number | string | ToastAction,
    arg3?: number
  ): { message: string; duration?: number; action?: ToastAction } => {
    let duration: number | undefined;
    let action: ToastAction | undefined;
    if (typeof arg2 === 'number') {
      duration = arg2;
    } else if (arg2 && typeof arg2 === 'object' && 'label' in arg2) {
      action = arg2;
      if (typeof arg3 === 'number') duration = arg3;
    } else if (typeof arg3 === 'number') {
      duration = arg3;
    }
    return { message, duration, action };
  };

  const success = useCallback(
    (message: string, arg2?: number | string | ToastAction, arg3?: number) => {
      const { duration, action } = normalizeParams(message, arg2, arg3);
      return addToast({ type: 'success', message, duration, action });
    },
    [addToast]
  );

  const error = useCallback(
    (message: string, arg2?: number | string | ToastAction, arg3?: number) => {
      const { duration, action } = normalizeParams(message, arg2, arg3);
      return addToast({ type: 'error', message, duration, action });
    },
    [addToast]
  );

  const warning = useCallback(
    (message: string, arg2?: number | string | ToastAction, arg3?: number) => {
      const { duration, action } = normalizeParams(message, arg2, arg3);
      return addToast({ type: 'warning', message, duration, action });
    },
    [addToast]
  );

  const info = useCallback(
    (message: string, arg2?: number | string | ToastAction, arg3?: number) => {
      const { duration, action } = normalizeParams(message, arg2, arg3);
      return addToast({ type: 'info', message, duration, action });
    },
    [addToast]
  );

  return (
    <ToastContext.Provider value={{ addToast, removeToast, success, error, warning, info }}>
      {children}

      {/* Google Material 3 Snackbar Viewport — Bottom-Left on Desktop, Bottom-Center on Mobile */}
      <div
        aria-live="polite"
        className="fixed bottom-5 left-1/2 -translate-x-1/2 sm:left-6 sm:translate-x-0 z-[9999] pointer-events-none px-4 sm:px-0 select-none w-full max-w-[380px] sm:w-auto flex justify-center sm:justify-start"
      >
        <AnimatePresence mode="wait">
          {activeToast && (
            <motion.div
              key={activeToast.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10, transition: { duration: 0.14 } }}
              transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
              role={activeToast.type === 'error' ? 'alert' : 'status'}
              className="pointer-events-auto bg-[#303134] text-[#f8f9fa] rounded-lg px-4 py-3 shadow-[0_4px_14px_rgba(0,0,0,0.3)] flex items-center gap-3 min-w-[240px] max-w-[380px]"
            >
              {activeToast.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-[#4ade80] flex-shrink-0" />
              )}
              {activeToast.type === 'error' && (
                <AlertCircle className="w-4 h-4 text-[#f87171] flex-shrink-0" />
              )}
              {activeToast.type === 'warning' && (
                <AlertTriangle className="w-4 h-4 text-[#fbbf24] flex-shrink-0" />
              )}
              {activeToast.type === 'info' && (
                <Info className="w-4 h-4 text-[#60a5fa] flex-shrink-0" />
              )}

              <p className="text-[13px] sm:text-sm font-normal text-[#f8f9fa] leading-snug flex-1 line-clamp-2">
                {activeToast.message}
              </p>

              {activeToast.action && (
                <button
                  type="button"
                  onClick={() => {
                    activeToast.action?.onClick();
                    removeToast(activeToast.id);
                  }}
                  className="text-xs sm:text-[13px] font-semibold text-[#8ab4f8] hover:text-[#aecbfa] px-1.5 py-0.5 rounded transition-colors cursor-pointer flex-shrink-0"
                >
                  {activeToast.action.label}
                </button>
              )}

              <button
                type="button"
                onClick={() => removeToast(activeToast.id)}
                aria-label="Dismiss"
                className="text-[#9aa0a6] hover:text-white transition-colors p-1 -mr-1 rounded-full hover:bg-white/10 cursor-pointer flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};
