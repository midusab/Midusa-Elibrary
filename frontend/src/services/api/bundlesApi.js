import { API_BASE_URL, authHeader } from './client';

/**
 * Get active bundle packs (Public)
 */
export async function getBundles() {
  try {
    const res = await fetch(`${API_BASE_URL}/bundles`);
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    }
    return [];
  } catch (err) {
    console.error('Error fetching bundle packs:', err);
    return [];
  }
}

/**
 * Get all bundle packs (Admin)
 */
export async function getAdminBundles(token) {
  try {
    const res = await fetch(`${API_BASE_URL}/bundles/admin`, {
      headers: { ...authHeader(token) }
    });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    }
    return [];
  } catch (err) {
    console.error('Error fetching admin bundles:', err);
    return [];
  }
}

/**
 * Create or update a bundle pack (Admin)
 */
export async function saveBundle(bundleData, token) {
  const res = await fetch(`${API_BASE_URL}/bundles/admin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    },
    body: JSON.stringify(bundleData)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to save bundle pack');
  }
  return res.json();
}

/**
 * Toggle bundle active state (Admin)
 */
export async function toggleBundle(id, token) {
  const res = await fetch(`${API_BASE_URL}/bundles/admin/${id}/toggle`, {
    method: 'PATCH',
    headers: { ...authHeader(token) }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to toggle bundle status');
  }
  return res.json();
}

/**
 * Delete bundle pack (Admin)
 */
export async function deleteBundle(id, token) {
  const res = await fetch(`${API_BASE_URL}/bundles/admin/${id}`, {
    method: 'DELETE',
    headers: { ...authHeader(token) }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to delete bundle pack');
  }
  return res.json();
}

/**
 * Auto-generate curated category bundle packs from customer behavior (Admin)
 */
export async function autoGenerateBundles(token) {
  const res = await fetch(`${API_BASE_URL}/bundles/admin/auto-generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token)
    }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to generate smart bundles');
  }
  return res.json();
}
