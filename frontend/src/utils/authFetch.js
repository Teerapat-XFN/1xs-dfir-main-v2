/**
 * Authenticated fetch helper. Reads the JWT from localStorage and attaches
 * it as an Authorization header. Falls back to plain fetch if no token.
 *
 * Usage:
 *   import { authFetch } from '../utils/authFetch';
 *   const res = await authFetch('/api/auth/users');
 *
 * NOTE: existing fetch() calls in legacy code do NOT need to be migrated —
 * Phase 1 keeps existing endpoints unauthenticated. Use this helper only for
 * new auth/user-management endpoints.
 */

const TOKEN_KEY = 'dfir_auth_token';

const getApiBase = () =>
  (typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL) || '';

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getDfirAuthHeaders() {
  const token = getAuthToken();
  return token ? { 'X-DFIR-Auth-Token': token } : {};
}

export async function authFetch(path, options = {}) {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const url = path.startsWith('http') ? path : `${getApiBase()}${path}`;
  return fetch(url, { ...options, headers });
}

export async function authFetchJson(path, options = {}) {
  const res = await authFetch(path, options);
  let data = null;
  try {
    data = await res.json();
  } catch { /* ignore */ }
  if (!res.ok) {
    const msg = (data && (data.detail || data.message)) || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.body = data;
    throw err;
  }
  return data;
}
