import { API_BASE_URL, authHeader } from './client';

/**
 * Get all registered users for admin
 */
export async function getAdminUsers(token) {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/users`, {
      headers: {
        ...authHeader(token)
      }
    });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    }
    return [];
  } catch (err) {
    console.error('Error fetching admin users:', err);
    return [];
  }
}

/**
 * Get live analytics for admin
 */
export async function getAdminAnalytics(token) {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/analytics`, {
      headers: {
        ...authHeader(token)
      }
    });
    if (res.ok) {
      return await res.json();
    }
    return null;
  } catch (err) {
    console.error('Error fetching admin analytics:', err);
    return null;
  }
}

/**
 * Get per-day website clicks and traffic breakdown (Admin only)
 */
export async function getDailyWebsiteClicks(token, days = 30) {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/daily-clicks?days=${encodeURIComponent(days)}`, {
      headers: {
        ...authHeader(token)
      }
    });
    if (res.ok) {
      return await res.json();
    }
    return null;
  } catch (err) {
    console.error('Error fetching daily website clicks:', err);
    return null;
  }
}

/**
 * Sync bestsellers according to sales count
 */
export async function syncBestsellers(token) {
  const res = await fetch(`${API_BASE_URL}/admin/sync-bestsellers`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to sync bestsellers');
  }
  return res.json();
}

/**
 * Automatically calculate and issue book prices & discounts from customer behavior (Admin)
 */
export async function autoPriceBooks(token) {
  const res = await fetch(`${API_BASE_URL}/admin/auto-price-books`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to auto-price books');
  }
  return res.json();
}

/**
 * Record a page visit (Analytics)
 */
export async function recordSiteVisit(visitData: Record<string, any> = {}, token?: string | null) {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/visit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? authHeader(token) : {})
      },
      body: JSON.stringify(visitData)
    });
    if (res.ok) {
      return await res.json();
    }
    return null;
  } catch {
    // Non-blocking for UI
    return null;
  }
}

/**
 * Get detailed website visit logs for admin:
 * Time, IP Address, Location, Device, Page, Account
 */
export async function getAdminSiteVisits(
  token: string | undefined,
  params: {
    page?: number;
    limit?: number;
    search?: string;
    device?: string;
    account?: string;
    days?: string | number;
  } = {}
) {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.search) qs.set('search', params.search);
  if (params.device && params.device !== 'all') qs.set('device', params.device);
  if (params.account && params.account !== 'all') qs.set('account', params.account);
  if (params.days !== undefined && params.days !== '') qs.set('days', String(params.days));

  const queryStr = qs.toString();
  const res = await fetch(`${API_BASE_URL}/admin/visits${queryStr ? `?${queryStr}` : ''}`, {
    headers: {
      ...authHeader(token)
    }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to fetch site visits');
  }
  return res.json();
}

/**
 * Reset all orders, payments, and purchase records (Admin only)
 * Allows a clean slate so M-Pesa auto-confirmation populates fresh data.
 */
export async function resetOrders(token) {
  const res = await fetch(`${API_BASE_URL}/admin/reset-orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to reset orders');
  }
  return res.json();
}

/**
 * Get all authors with biography details (Admin only)
 */
export async function getAdminAuthors(token) {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/authors`, {
      headers: {
        ...authHeader(token)
      }
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) return data;
      if (Array.isArray(data?.authors)) return data.authors;
      return [];
    }
    return [];
  } catch (err) {
    console.error('Error fetching admin authors:', err);
    return [];
  }
}

/**
 * Add or update author biography
 */
export async function saveAuthorBio(authorData, token) {
  const res = await fetch(`${API_BASE_URL}/admin/authors`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    },
    body: JSON.stringify(authorData)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to save author biography');
  }
  return res.json();
}
