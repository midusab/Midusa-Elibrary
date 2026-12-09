import { motion } from 'framer-motion';

const Card = ({ 
  children, 
  className = '', 
  hover = true,
  glassmorphism = true 
}) => {
  const baseStyles = 'rounded-2xl';
  const hoverStyles = hover ? 'hover-lift' : '';
  const surfaceStyles = glassmorphism 
    ? 'bg-white border border-slate-200 shadow-xs transition-all duration-200' 
    : 'bg-white border border-slate-200 shadow-xs';
  
  return (
    <motion.div
      whileHover={hover ? { y: -2 } : {}}
      className={`${baseStyles} ${hoverStyles} ${surfaceStyles} ${className}`}
    >
      {children}
    </motion.div>
  );
};

export default Card;
