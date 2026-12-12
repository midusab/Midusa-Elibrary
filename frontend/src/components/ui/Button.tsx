import type { ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';

export type ButtonVariant = 'primary' | 'tonal' | 'cart' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  children?: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  disabled?: boolean;
}

const Button = ({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled = false,
  ...props
}: ButtonProps) => {
  const baseStyles =
    'inline-flex items-center justify-center font-medium rounded-full transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-[#1E90FF]/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-[#1E90FF] text-white hover:bg-[#167CD9] hover:shadow-sm active:scale-[0.98]',
    tonal: 'bg-[#E8F3FF] text-[#1063B0] hover:bg-[#D5E9FF] active:scale-[0.98]',
    cart: 'bg-[#F40009] text-white hover:bg-[#CC0007] active:bg-[#F40009]/65 active:scale-[0.98]',
    secondary: 'bg-[#202124] text-white hover:bg-[#3c4043] active:scale-[0.98]',
    outline: 'border border-[#dadce0] bg-white text-[#3c4043] hover:bg-[#f8f9fa] hover:border-[#1E90FF] hover:text-[#1E90FF] active:scale-[0.98]',
    ghost: 'text-[#5f6368] hover:text-[#1E90FF] hover:bg-[#E8F3FF]/60',
    danger: 'bg-[#dc2626] text-white hover:bg-[#b91c1c] active:scale-[0.98]',
  };

  const sizes: Record<ButtonSize, string> = {
    sm: 'px-3.5 py-1.5 text-xs',
    md: 'px-5 py-2.5 text-xs sm:text-sm',
    lg: 'px-6 py-3 text-sm sm:text-base',
  };

  return (
    <motion.button
      whileTap={!disabled ? { scale: 0.98 } : undefined}
      className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled}
      {...props}
    >
      {children}
    </motion.button>
  );
};

export default Button;
