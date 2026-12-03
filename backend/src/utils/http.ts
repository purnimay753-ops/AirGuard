import { AppError } from './AppError';

interface FetchJsonOptions {
  timeoutMs?: number;
  retries?: number;
  serviceName: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GET a JSON URL with a timeout and limited retries (network errors and 5xx only).
 * Throws AppError(503) with a friendly message when the upstream service fails.
 */
export async function fetchJson<T>(url: string, { timeoutMs = 10_000, retries = 2, serviceName }: FetchJsonOptions): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (res.status === 429) {
        throw new AppError(503, 'UPSTREAM_RATE_LIMITED', `${serviceName} rate limit reached. Please try again later.`);
      }
      if (res.status >= 500) throw new Error(`${serviceName} responded with HTTP ${res.status}`);
      if (!res.ok) {
        const body = await res.text();
        throw new AppError(502, 'UPSTREAM_BAD_REQUEST', `${serviceName} rejected the request (HTTP ${res.status}): ${body.slice(0, 200)}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if (err instanceof AppError) throw err; // not retryable
      if (attempt < retries) await sleep(500 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }

  const reason = lastError instanceof Error && lastError.name === 'AbortError' ? 'timed out' : 'is unreachable';
  throw new AppError(503, 'UPSTREAM_UNAVAILABLE', `${serviceName} ${reason}. Please try again later.`, {
    cause: lastError instanceof Error ? lastError.message : String(lastError),
  });
}
