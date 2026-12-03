/**
 * Minimal fetch wrapper for the AirGuard API.
 * - Adds the JWT to every request.
 * - Turns every failure into an ApiError with a user-friendly message.
 * - Notifies the app when the session is no longer valid (→ redirect to login).
 *
 * Note: the token is kept in localStorage for simplicity. An httpOnly cookie
 * would protect it better against XSS (listed under future scope).
 */

const API_BASE = import.meta.env.VITE_API_URL ?? '';
const TOKEN_KEY = 'airguard.token';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: { field: string; message: string }[] | unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Field-level validation messages, keyed by field name. */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {};
    return Object.fromEntries(
      (this.details as { field: string; message: string }[]).map((d) => [d.field.split('.').pop() ?? d.field, d.message]),
    );
  }
}

let token: string | null = readToken();
let unauthorizedHandler: (() => void) | null = null;

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(value: string | null) {
  token = value;
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable (private mode): keep the token in memory only */
  }
}

export const getToken = () => token;

export function onUnauthorized(handler: () => void) {
  unauthorizedHandler = handler;
}

const SESSION_CODES = new Set(['TOKEN_EXPIRED', 'INVALID_TOKEN', 'ACCOUNT_NOT_FOUND', 'UNAUTHORIZED']);

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
}

export interface ApiResponse<T> {
  data: T;
  meta?: Record<string, number>;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const url = `${API_BASE}/api${path}${params.size ? `?${params}` : ''}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? 'GET',
      signal: options.signal,
      headers: {
        Accept: 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the AirGuard server. Check that it is running and try again.');
  }

  if (res.status === 204) return { data: undefined as T };

  let body: { data?: T; meta?: Record<string, number>; error?: { code: string; message: string; details?: unknown } };
  try {
    body = await res.json();
  } catch {
    throw new ApiError(res.status, 'BAD_RESPONSE', 'The server sent an unexpected response. Please try again.');
  }

  if (!res.ok) {
    const error = body.error ?? { code: 'UNKNOWN', message: 'Something went wrong. Please try again.' };
    if (res.status === 401 && SESSION_CODES.has(error.code) && token) unauthorizedHandler?.();
    throw new ApiError(res.status, error.code, error.message, error.details);
  }
  return { data: body.data as T, meta: body.meta };
}

/** Human-readable message for any thrown value. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return 'Something went wrong. Please try again.';
}
