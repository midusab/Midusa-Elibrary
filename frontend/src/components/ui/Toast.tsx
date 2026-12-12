import { motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import type { ToastType } from '../../context/ToastContext';

export interface ToastProps {
  type?: ToastType;
  message: string;
  onClose?: () => void;
}

const Toast = ({ type = 'info', message, onClose }: ToastProps) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
      role={type === 'error' ? 'alert' : 'status'}
      className="bg-[#303134] text-[#f8f9fa] rounded-lg px-4 py-3 shadow-[0_4px_14px_rgba(0,0,0,0.3)] flex items-center gap-3 min-w-[240px] max-w-[380px]"
    >
      {type === 'success' && <CheckCircle2 className="w-4 h-4 text-[#4ade80] flex-shrink-0" />}
      {type === 'error' && <AlertCircle className="w-4 h-4 text-[#f87171] flex-shrink-0" />}
      {type === 'warning' && <AlertTriangle className="w-4 h-4 text-[#fbbf24] flex-shrink-0" />}
      {type === 'info' && <Info className="w-4 h-4 text-[#60a5fa] flex-shrink-0" />}

      <p className="flex-1 text-[13px] sm:text-sm font-normal text-[#f8f9fa] leading-snug line-clamp-2">
        {message}
      </p>

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="p-1 -mr-1 text-[#9aa0a6] hover:text-white rounded-full hover:bg-white/10 transition-colors flex-shrink-0 cursor-pointer"
          aria-label="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </motion.div>
  );
};

export default Toast;
