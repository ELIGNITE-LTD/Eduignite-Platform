import { reportApiFailure } from '@/lib/watch-reporter';
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import {
  isOfflineError,
  readCache,
  writeCache,
  enqueue,
  newIdempotencyKey,
  initOfflineSync,
} from '@/lib/offline';
import { initOfflinePack } from '@/lib/offline-pack';
import { invalidateAfterWrite } from './invalidation';
import {
  announceCreditsChanged,
  announceInsufficientCredits,
  requestCreditConfirmation,
} from '@/lib/ai-credits';
import { isNativeApp } from '@/lib/native-download';

export const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

// On the native build every request goes through CapacitorHttp, which cannot
// send a real multipart/form-data body with file bytes. So on native we turn a
// FormData upload into a small base64 JSON envelope that CapacitorHttp forwards
// fine; the backend's Base64MultipartParser (matched only by this content type)
// rebuilds it into normal fields + files. Web and desktop keep using FormData.
const UPLOAD_CONTENT_TYPE = 'application/x-eduignite-base64-upload';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the file to upload.'));
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

async function encodeFormDataForNative(form: FormData): Promise<string> {
  const fields: Record<string, string | string[]> = {};
  const files: Array<{ field: string; filename: string; content_type: string; data: string }> = [];
  // @ts-ignore - entries() exists on FormData in the WebView
  const entries: Array<[string, any]> = Array.from(form.entries());
  for (const [key, value] of entries) {
    if (typeof Blob !== 'undefined' && value instanceof Blob) {
      files.push({
        field: key,
        filename: (value as File).name || 'upload',
        content_type: value.type || 'application/octet-stream',
        data: await blobToBase64(value),
      });
    } else {
      const str = value == null ? '' : String(value);
      const existing = fields[key];
      if (existing === undefined) fields[key] = str;
      else if (Array.isArray(existing)) existing.push(str);
      else fields[key] = [existing, str];
    }
  }
  return JSON.stringify({ fields, files });
}

export const apiClient = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

// Request interceptor: attach JWT access token from localStorage
apiClient.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('eduignite_access_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }

  // Every write carries a key from its very first attempt, not only from the
  // replay. The dangerous case is a request that reaches the server and whose
  // answer is lost: the device sees a timeout, cannot tell that from a request
  // that never arrived, and queues it. Carrying the key from the start means
  // the server recognises that replay and returns the original result rather
  // than taking the payment a second time.
  const method = (config.method || 'get').toLowerCase();
  if (method !== 'get' && !config.headers['Idempotency-Key']) {
    config.headers['Idempotency-Key'] = newIdempotencyKey();
  }

  // This app can show what a heavy AI request will cost and ask first, so the
  // server may ask it to (see handleAiCredits below).
  if (isAiRequest(config.url)) {
    config.headers['X-AI-Credits-Client'] = '1';
  }

  // Native multipart uploads: CapacitorHttp cannot send real file bodies, so
  // encode the FormData as a base64 JSON envelope the backend rebuilds.
  if (isNativeApp() && typeof FormData !== 'undefined' && config.data instanceof FormData) {
    config.data = await encodeFormDataForNative(config.data);
    config.headers['Content-Type'] = UPLOAD_CONTENT_TYPE;
  }

  return config;
});

function isAiRequest(url?: string): boolean {
  return Boolean(url && (url.includes('/ai/') || url.includes('/ai_features/') || url.includes('/ai-marking/')));
}

/**
 * Every AI feature pays in AI credits, and every one of them is covered here,
 * once, rather than on each page.
 *
 * A heavy request is answered 409 with its estimated cost: the person is
 * shown the cost and the request is sent again only if they agree. A request
 * that cannot be afforded is answered 402: the person is shown their balance
 * and the way to buy more. Either way the page that made the request still
 * receives an error it can show, and no credits have been spent.
 */
async function handleAiCredits(error: AxiosError): Promise<unknown | undefined> {
  const request = error.config as (InternalAxiosRequestConfig & { _creditsConfirmed?: boolean }) | undefined;
  const data: any = error.response?.data;
  if (!request || !data || typeof data !== 'object') return undefined;

  if (error.response?.status === 409 && data.code === 'ai_credits_confirmation_required' && !request._creditsConfirmed) {
    const proceed = await requestCreditConfirmation(data.estimate, data.balance);
    if (proceed) {
      request._creditsConfirmed = true;
      request.headers['X-AI-Credits-Confirm'] = '1';
      return apiClient(request);
    }
    data.message = 'Cancelled. No AI credits were used.';
    (error as any).aiCreditsCancelled = true;
    return undefined;
  }

  if (error.response?.status === 402 && data.code === 'ai_credits_insufficient') {
    announceInsufficientCredits(data);
    (error as any).aiCreditsHandled = true;
  }
  return undefined;
}

/**
 * Work that must never be queued and replayed later.
 *
 * Almost everything is safe to record now and send later: a payment already
 * taken in cash, a register, marks. These are not. A mobile money collection
 * asks a gateway to take money from someone's phone right now; replaying it
 * three days later would charge a parent out of nowhere, for a transaction
 * nobody is standing in front of any more. Signing in and one-time codes only
 * mean anything against a live server too.
 *
 * These fail as they always did, and the person is told to try again when
 * there is a connection.
 */
function mustNotBeQueued(url: string): boolean {
  return (
    url.includes('/auth/') ||
    url.includes('/otp') ||
    url.includes('/ai/') ||
    url.includes('/ai_features/') ||
    url.includes('/ai-marking/')
  );
}

/**
 * A file upload cannot be queued.
 *
 * FormData cannot be stored in IndexedDB - it is not structured-cloneable - so
 * a queued upload would come back empty and replay as a request with no file
 * in it. Failing now, visibly, is far better than appearing to save someone's
 * photo or document and sending nothing days later.
 */
function carriesAFile(data: unknown): boolean {
  return typeof FormData !== 'undefined' && data instanceof FormData;
}

// Response interceptor: on 401, attempt token refresh, then retry
let isRefreshing = false;
let failedQueue: Array<{ resolve: Function; reject: Function }> = [];

const processQueue = (error: AxiosError | null, token: string | null = null) => {
  failedQueue.forEach((p) => { error ? p.reject(error) : p.resolve(token); });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => {
    // Cache successful GET reads so they are available offline (WhatsApp-style).
    try {
      const cfg = response.config as InternalAxiosRequestConfig;
      const method = (cfg.method || 'get').toLowerCase();
      // AI work done or credits bought: every balance on screen re-reads.
      if (method !== 'get' && isAiRequest(cfg.url) && !cfg.url?.includes('/estimate/')) {
        announceCreditsChanged();
      }
      // A record was created / changed / removed: refresh the cached lists
      // that could contain it so every module sees it without a reload.
      if (method !== 'get' && method !== 'head' && method !== 'options') {
        invalidateAfterWrite(cfg.url);
      }
      if (
        method === 'get' &&
        response.data &&
        typeof response.data === 'object' &&
        !cfg.url?.includes('/auth/')
      ) {
        void writeCache(cfg, response.data);
      }
    } catch {
      /* caching is best-effort */
    }
    return response;
  },
  async (error: AxiosError) => {
    reportApiFailure(error as never);
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
      headers?: any;
    };

    // ---- Offline handling ----------------------------------------------
    // When the request never reached the server, serve cached reads and queue
    // writes for automatic replay on reconnect. Auth calls and outbox replays
    // are never intercepted.
    const isReplay = Boolean(originalRequest?.headers?.['x-eduignite-replay']);
    const isLiveOnly =
      mustNotBeQueued(originalRequest?.url || '') ||
      carriesAFile(originalRequest?.data) ||
      originalRequest?.headers?.['Content-Type'] === UPLOAD_CONTENT_TYPE ||
      // Passwords and one-time credentials are never held in the offline outbox.
      ((originalRequest?.method || 'get').toLowerCase() !== 'get' &&
        /\/(proprietor|users\/proprietors)\//.test(originalRequest?.url || ''));
    if (originalRequest && !isReplay && !isLiveOnly && isOfflineError(error)) {
      const method = (originalRequest.method || 'get').toLowerCase();
      if (method === 'get') {
        const cached = await readCache(originalRequest);
        if (cached !== undefined) {
          return {
            data: cached,
            status: 200,
            statusText: 'OK (offline cache)',
            headers: {},
            config: originalRequest,
            request: null,
          };
        }
      } else {
        await enqueue(originalRequest);
        let optimistic: any = {};
        try {
          optimistic =
            typeof originalRequest.data === 'string'
              ? JSON.parse(originalRequest.data)
              : originalRequest.data || {};
        } catch {
          optimistic = {};
        }
        return {
          data: { ...optimistic, _offlineQueued: true },
          status: 202,
          statusText: 'Queued offline',
          headers: {},
          config: originalRequest,
          request: null,
        };
      }
    }

    const credited = await handleAiCredits(error);
    if (credited !== undefined) {
      return credited;
    }

    const isBrowser = typeof window !== 'undefined';
    const currentPath = isBrowser ? window.location.pathname : '';
    const refresh = isBrowser ? localStorage.getItem('eduignite_refresh_token') : null;
    const access = isBrowser ? localStorage.getItem('eduignite_access_token') : null;
    const isAuthEndpoint = Boolean(originalRequest?.url?.includes('/auth/'));

    if (error.response?.status === 401 && !originalRequest._retry) {
      // Public pages can make unauthenticated requests; do not force a reload loop
      // when there is no active session to refresh.
      if (!refresh || !access || isAuthEndpoint) {
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return apiClient(originalRequest);
        });
      }
      originalRequest._retry = true;
      isRefreshing = true;
      try {
        if (!refresh) throw new Error('No refresh token');
        const { data } = await axios.post(`${BASE_URL}/auth/refresh/`, { refresh });
        const newAccess = data.access;
        localStorage.setItem('eduignite_access_token', newAccess);
        processQueue(null, newAccess);
        originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError as AxiosError, null);
        // Sign the person out only when the server really refused the refresh
        // token (400/401/403). A network error, timeout or 5xx/gateway error
        // during an outage says nothing about the session: keep the tokens so
        // an outage never logs anybody out.
        const refreshStatus = (refreshError as AxiosError)?.response?.status;
        const sessionRejected = refreshStatus === 400 || refreshStatus === 401 || refreshStatus === 403;
        if (!sessionRejected) {
          return Promise.reject(refreshError);
        }
        localStorage.removeItem('eduignite_access_token');
        localStorage.removeItem('eduignite_refresh_token');
        localStorage.removeItem('eduignite_user');
        if (isBrowser && currentPath !== '/login') {
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  }
);

export const setTokens = (access: string, refresh: string) => {
  localStorage.setItem('eduignite_access_token', access);
  localStorage.setItem('eduignite_refresh_token', refresh);
};

export const clearTokens = () => {
  localStorage.removeItem('eduignite_access_token');
  localStorage.removeItem('eduignite_refresh_token');
  localStorage.removeItem('eduignite_user');
};

export const getAccessToken = () =>
  typeof window !== 'undefined'
    ? localStorage.getItem('eduignite_access_token') || localStorage.getItem('access_token')
    : null;

// Start the offline outbox sync engine (flushes queued writes on reconnect).
if (typeof window !== 'undefined') {
  initOfflineSync(apiClient);
  initOfflinePack(apiClient);
}
