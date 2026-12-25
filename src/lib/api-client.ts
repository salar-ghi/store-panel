import axios, { InternalAxiosRequestConfig } from 'axios';
import {
  getToken,
  getRefreshToken,
  clearToken,
  setToken,
  setRefreshToken,
} from './token';

const API_URL = import.meta.env.VITE_API_URL;

declare module 'axios' {
  export interface AxiosRequestConfig {
    /**
     * When true, a 401 on this background/optional probe will NOT force a full-app logout.
     */
    _skipAuthLogout?: boolean;
    _retry?: boolean;
  }
}

const apiClient = axios.create({
  baseURL: API_URL,
  withCredentials: true, // Enables transmitting HttpOnly cookies (with SameSite and Secure flags) in production
  headers: {
    'Content-Type': 'application/json',
  },
});

export function forceLogout(unauthorized = false) {
  clearToken();
  if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    window.location.href = unauthorized ? '/login?unauthorized=1' : '/login?expired=1';
  }
}

// Concurrency control for Refresh Token Rotation
let isRefreshing = false;
let failedQueue: Array<{
  resolve: (value?: string | null) => void;
  reject: (reason?: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((promise) => {
    if (error) {
      promise.reject(error);
    } else {
      promise.resolve(token);
    }
  });
  failedQueue = [];
};

interface RefreshEnvelope {
  token?: string;
  accessToken?: string;
  refreshToken?: string;
  data?: {
    token?: string;
    accessToken?: string;
    refreshToken?: string;
  };
}

/**
 * Attempt to refresh the access token via backend refresh endpoint.
 * Supports BOTH:
 *  1) HttpOnly cookie-based refresh (`withCredentials: true`)
 *  2) Explicit `{ refreshToken }` body + `ApiResponse<T>` (`data.token` / `data.refreshToken`) used by RetailEcommerce
 */
async function attemptRefresh(): Promise<{ token: string | null; forbidden: boolean }> {
  try {
    const storedRefreshToken = getRefreshToken();
    const body = storedRefreshToken ? { refreshToken: storedRefreshToken } : {};

    const response = await axios.post<RefreshEnvelope>(
      `${API_URL || ''}/api/Auth/admin/refresh`,
      body,
      { withCredentials: true },
    );

    const payload = response.data?.data ?? response.data;
    const newToken = (payload?.token || payload?.accessToken || '').trim();
    const nextRefresh = payload?.refreshToken?.trim();

    if (newToken && newToken !== 'undefined') {
      setToken(newToken);
      if (nextRefresh) {
        setRefreshToken(nextRefresh);
      }
      return { token: newToken, forbidden: false };
    }
    return { token: null, forbidden: false };
  } catch (err: unknown) {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 403) {
      clearToken();
      return { token: null, forbidden: true };
    }
    return { token: null, forbidden: false };
  }
}

export async function refreshAuthToken(): Promise<string | null> {
  const result = await attemptRefresh();
  if (result.forbidden) {
    forceLogout(true);
  }
  return result.token;
}

// Request interceptor — attach valid access token if present and let FormData set its own multipart boundary
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = getToken();
    if (token && token !== 'dev-token') {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      if (typeof config.headers?.delete === 'function') {
        config.headers.delete('Content-Type');
      } else if (config.headers) {
        delete config.headers['Content-Type'];
      }
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Response interceptor — handle 401s and trigger Refresh Token Rotation (403 Forbidden NEVER logs out)
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response ? error.response.status : null;
    const isAuthEndpoint = originalRequest?.url?.toLowerCase().includes('/api/auth/');
    const skipAuthLogout = Boolean(originalRequest?._skipAuthLogout);

    if (status === 401 && skipAuthLogout) {
      return Promise.reject(error);
    }

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      if (isRefreshing) {
        return new Promise<string | null>((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            if (token) {
              originalRequest.headers['Authorization'] = `Bearer ${token}`;
            }
            return apiClient(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const { token: refreshedToken, forbidden } = await attemptRefresh();
        if (refreshedToken) {
          processQueue(null, refreshedToken);
          originalRequest.headers['Authorization'] = `Bearer ${refreshedToken}`;
          return apiClient(originalRequest);
        } else {
          processQueue(
            new Error(forbidden ? 'Session refresh forbidden' : 'Session refresh failed'),
            null,
          );
          forceLogout(forbidden);
          return Promise.reject(error);
        }
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        forceLogout();
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    if (status === 401 && !isAuthEndpoint && (!originalRequest || originalRequest._retry)) {
      forceLogout();
    }

    return Promise.reject(error);
  },
);

export default apiClient;
