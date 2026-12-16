type RequestOptions = { body?: unknown; signal?: AbortSignal };

// An answer the backend gave with an error status; errors without an answer (unreachable, timeout) stay plain Errors.
class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields: string[] = []
  ) {
    super(message);
  }
}

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;
export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;
export const isConflict = (error: unknown) => error instanceof ApiError && error.status === 409;
export const invalidFields = (error: unknown) => (error instanceof ApiError ? error.fields : []);

const TIMEOUT_MS = 15000;
const base = (import.meta.env.VITE_BACKEND_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

export const backendUrl = (path: string) => base + path;

let csrfToken: string | null = null;
export const setCsrfToken = (token: string | null) => {
  csrfToken = token;
};

// Told when the session can no longer be refreshed, so the app can ask the user to log in again.
const endedListeners = new Set<() => void>();
export function onSessionEnded(listener: () => void) {
  endedListeners.add(listener);
  return () => void endedListeners.delete(listener);
}

// One refresh at a time: requests that hit an expired access token together all wait for the same one.
let refreshing: Promise<boolean> | null = null;
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(base + '/auth/refresh', { method: 'POST', credentials: 'include', headers: { accept: 'application/json' } })
    .then(async (response) => {
      if (!response.ok) return false;
      setCsrfToken(((await response.json()) as { csrf_token: string }).csrf_token);
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

const NO_REFRESH = new Set(['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout']);

// FastAPI sends `detail` as a string for HTTPException and as a list of {msg} for validation errors.
function detail(body: unknown): string | null {
  const value = (body as { detail?: unknown } | null)?.detail;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map((item: { msg?: unknown }) => String(item?.msg ?? '')).join('; ') || null;
  return null;
}

function fields(body: unknown): string[] {
  const value = (body as { detail?: unknown } | null)?.detail;
  if (!Array.isArray(value)) return [];
  return value.map((item: { loc?: unknown[] }) => item?.loc?.at(-1)).filter((field): field is string => typeof field === 'string');
}

export async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  { body, signal }: RequestOptions = {},
  retried = false
): Promise<T> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET' && csrfToken) headers['x-csrf-token'] = csrfToken;
  let response: Response;
  try {
    response = await fetch(base + path, {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (reason) {
    if (signal?.aborted) throw reason;
    throw new Error(timeout.aborted ? 'The server took too long to answer.' : "Couldn't reach the server. It may be restarting.");
  }
  // The access token lasts hours and the refresh token weeks, so an expired one is renewed once and the request repeated.
  if (response.status === 401 && !NO_REFRESH.has(path)) {
    if (!retried && (await refreshSession())) return request<T>(method, path, { body, signal }, true);
    setCsrfToken(null);
    for (const listener of endedListeners) listener();
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(detail(payload) ?? 'The server ran into an error.', response.status, fields(payload));
  if (response.status === 204) return undefined as T;
  if (payload === null) throw new Error("The server sent an answer the dashboard can't read.");
  return payload as T;
}
