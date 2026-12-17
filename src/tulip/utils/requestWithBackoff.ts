/**
 * Resilient request deduplication and exponential backoff utilities.
 * Ensures any future optional network/API requests never fire duplicates on
 * React re-renders and gracefully handle HTTP 429 / "Rate exceeded" responses.
 * Note: The 3D botanical experience itself runs 100% locally in WebGL/Three.js
 * and requires zero Gemini API or external network calls to render.
 */

export interface BackoffOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
}

const inFlightRequests = new Map<string, Promise<unknown>>();

function isRateLimitError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const record = err as Record<string, unknown>;
    if (record.status === 429) return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /429|rate\s*exceeded|quota|too many requests|resource_exhausted/i.test(msg);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function requestWithBackoff<T>(
  key: string,
  fn: () => Promise<T>,
  options: BackoffOptions = {},
): Promise<T> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const maxRetries = options.maxRetries ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 600;
  const maxDelayMs = options.maxDelayMs ?? 8000;

  const task = (async () => {
    let attempt = 0;
    while (true) {
      try {
        return await fn();
      } catch (err) {
        if (attempt >= maxRetries || !isRateLimitError(err)) {
          throw err;
        }
        const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
        const jitter = exp * (0.75 + Math.random() * 0.5);
        attempt += 1;
        await sleep(jitter);
      }
    }
  })();

  inFlightRequests.set(key, task);
  try {
    return await task;
  } finally {
    inFlightRequests.delete(key);
  }
}
