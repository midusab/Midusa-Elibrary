import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { getCategories } from '../services/api';
import type { Category } from '../types';

export interface CategoryContextValue {
  categories: Category[];
  isLoading: boolean;
  refreshCategories: () => Promise<Category[]>;
}

const CategoryContext = createContext<CategoryContextValue>({
  categories: [],
  isLoading: true,
  refreshCategories: () => Promise.resolve([])
});

export function CategoryProvider({ children }: { children: ReactNode }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refreshCategories = useCallback(async () => {
    try {
      const data = await getCategories();
      const list = Array.isArray(data) ? data : [];
      setCategories(list);
      return list;
    } catch (err) {
      console.error('Error fetching real-time categories:', err);
      return [];
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCategories();
  }, [refreshCategories]);

  return (
    <CategoryContext.Provider value={{ categories, isLoading, refreshCategories }}>
      {children}
    </CategoryContext.Provider>
  );
}

export function useCategories() {
  return useContext(CategoryContext);
}
