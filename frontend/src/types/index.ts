export interface BookReview {
  id: string;
  user?: string;
  reviewerName?: string;
  rating: number;
  comment: string;
  verifiedPurchase?: boolean;
  date?: string;
  createdAt?: string;
}

export interface Book {
  id: string;
  slug?: string;
  bookUrl?: string;
  title: string;
  author: string;
  authorBio?: string;
  description?: string;
  isbn?: string;
  seoTitle?: string;
  seoDescription?: string;
  isPublished?: boolean;
  category?: string;
  categorySlug?: string;
  coverImage?: string;
  pdfUrl?: string;
  hasPdf?: boolean;
  price: number;
  originalPrice?: number;
  discountPercent?: number;
  discount?: number;
  rating?: number;
  featured?: boolean;
  bestseller?: boolean;
  clicks?: number;
  reviews?: BookReview[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Category {
  id: string | number;
  name: string;
  slug?: string;
  description?: string;
  imageUrl?: string;
}

export interface CartItem extends Partial<Book> {
  id: string;
  title: string;
  price: number;
  effectivePrice?: number;
  quantity: number;
  isBundle?: boolean;
  bundleId?: string;
  books?: Book[];
  flashDiscountPercent?: number;
}

export interface AuthUser {
  id?: string;
  uid?: string;
  email: string;
  fullname?: string;
  displayName?: string;
  role?: 'admin' | 'user' | string;
  isAdmin?: boolean;
  token?: string;
  photoURL?: string;
}

export interface FlashPricing {
  salePrice: number;
  originalPrice: number;
  discountPercent: number;
  savings: number;
}

export interface PaginatedBooksResponse {
  books: Book[];
  total: number;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  } | null;
}

export interface PriceRangeOption {
  id: string;
  label: string;
  min: number;
  max: number;
}
