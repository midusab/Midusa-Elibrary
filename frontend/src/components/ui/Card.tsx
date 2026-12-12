import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

export interface CardProps {
  children?: ReactNode;
  className?: string;
  hover?: boolean;
  glassmorphism?: boolean;
}

const Card = ({
  children,
  className = '',
  hover = true,
  glassmorphism = true,
}: CardProps) => {
  const baseStyles = 'rounded-2xl';
  const hoverStyles = hover
    ? 'hover:shadow-[0_4px_12px_rgba(60,64,67,0.12)] hover:border-[#c6dafc]'
    : '';
  const surfaceStyles = glassmorphism
    ? 'bg-white border border-[#dadce0] transition-all duration-200'
    : 'bg-white border border-[#dadce0]';

  return (
    <motion.div
      whileHover={hover ? { y: -2 } : undefined}
      className={`${baseStyles} ${hoverStyles} ${surfaceStyles} ${className}`}
    >
      {children}
    </motion.div>
  );
};

export default Card;
