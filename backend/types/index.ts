import type { Request } from 'express';

export interface AuthenticatedUser {
  id?: string;
  email: string;
  fullname?: string;
  role: 'admin' | 'user' | string;
  isAdmin: boolean;
  [key: string]: unknown;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser | null;
}

export interface BookPricingInput {
  id?: string | null;
  bookId?: string | null;
  title?: string;
  category?: string;
  author?: string;
  rating?: number | string;
  featured?: boolean;
  bestseller?: boolean;
  clicks_count?: number;
  price?: number;
  discount?: number;
}

export interface BookPricingResult {
  price: number;
  originalPrice: number;
  basePrice: number;
  discount: number;
  reason: string;
  metrics: {
    salesCount: number;
    clicks: number;
    categoryTier: string;
    categorySales: number;
    conversionRate: number;
    effectiveRating: number;
  };
}
