import { API_BASE_URL, authHeader } from './client';

/**
 * Get live synchronized quote from backend before checkout
 */
export async function quoteOrder(items: any[], token?: string, displayCurrency?: string) {
  const res = await fetch(`${API_BASE_URL}/orders/quote`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? authHeader(token) : {})
    },
    body: JSON.stringify({ items, ...(displayCurrency ? { displayCurrency } : {}) })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to synchronize cart prices');
  }
  return res.json();
}

/**
 * Create Order in backend database
 */
export async function createOrder(orderData: any, token?: string) {
  const res = await fetch(`${API_BASE_URL}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? authHeader(token) : {})
    },
    body: JSON.stringify(orderData)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.details || err.error || 'Failed to create order');
  }
  return res.json();
}

/**
 * Claim a completed guest M-Pesa order into the newly signed-in user's permanent library
 */
export async function claimGuestOrder(orderId: string, guestOrderToken: string, token: string) {
  const res = await fetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderId)}/claim`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token),
      'x-guest-order-token': guestOrderToken,
    },
    body: JSON.stringify({ guestOrderToken }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to save books to your library');
  }
  return data;
}

/**
 * Fetch current user orders from backend
 */
export async function getUserOrders(token) {
  if (!token) return [];
  try {
    const res = await fetch(`${API_BASE_URL}/orders/my-orders`, {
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
    console.error('Error fetching user orders:', err);
    return [];
  }
}

/**
 * Fetch current user verified purchased books from backend
 */
export async function getUserPurchases(token) {
  if (!token) return [];
  try {
    const res = await fetch(`${API_BASE_URL}/orders/my-purchases`, {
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
    console.error('Error fetching user purchases:', err);
    return [];
  }
}

/**
 * Fetch single order by ID
 */
export async function getOrderById(id, token) {
  const res = await fetch(`${API_BASE_URL}/orders/${id}`, {
    headers: {
      ...authHeader(token)
    }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to fetch order');
  }
  return res.json();
}

/**
 * Fetch all orders for admin
 */
export async function getAllOrders(
  token?: string,
  params: { status?: string; channel?: string; page?: number | string; limit?: number | string } = {}
) {
  try {
    const query = new URLSearchParams();
    if (params.status && params.status !== 'all') query.append('status', params.status);
    if (params.channel && params.channel !== 'all') query.append('channel', params.channel);
    if (params.page) query.append('page', String(params.page));
    if (params.limit) query.append('limit', String(params.limit));

    const res = await fetch(`${API_BASE_URL}/orders/admin/all?${query.toString()}`, {
      headers: {
        ...authHeader(token)
      }
    });
    if (res.ok) {
      const data = await res.json();
      return {
        orders: Array.isArray(data.orders) ? data.orders : (Array.isArray(data) ? data : []),
        total: data.total || (Array.isArray(data.orders) ? data.orders.length : (Array.isArray(data) ? data.length : 0))
      };
    }
    return { orders: [], total: 0 };
  } catch (err) {
    console.error('Error fetching admin orders:', err);
    return { orders: [], total: 0 };
  }
}

/**
 * Update order status (Admin)
 */
export async function updateOrderStatus(orderId, status, token) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/status`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    },
    body: JSON.stringify({ status })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update order status');
  }
  return res.json();
}

/**
 * Delete an order from history (only non-completed orders)
 */
export async function deleteOrder(orderId, token) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}`, {
    method: 'DELETE',
    headers: {
      ...authHeader(token)
    }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to delete order');
  }
  return res.json();
}

/**
 * Admin-only: assign an unlinked completed order to a user account by email
 */
export async function assignOrderToUser(orderId: string, email: string, token: string) {
  const res = await fetch(`${API_BASE_URL}/orders/admin/${encodeURIComponent(orderId)}/assign`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token),
    },
    body: JSON.stringify({ email }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to assign order to user');
  }
  return data;
}

/**
 * Admin-only: permanently delete an order and its linked payment/item/purchase records
 */
export async function adminDeleteOrder(orderId: string, token: string) {
  const res = await fetch(`${API_BASE_URL}/orders/admin/${encodeURIComponent(orderId)}`, {
    method: 'DELETE',
    headers: {
      ...authHeader(token),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete order');
  }
  return data;
}
