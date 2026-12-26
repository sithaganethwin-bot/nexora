export class ProviderApiError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "TIMEOUT"
      | "RATE_LIMITED"
      | "UNAUTHORIZED"
      | "INVALID_URL"
      | "HTTP_ERROR"
      | "PARSE_ERROR"
      | "NETWORK_ERROR",
    public readonly httpStatus?: number
  ) {
    super(message);
    this.name = "ProviderApiError";
  }
}

export interface SafeFetchOptions {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Maximum retries on transient network/timeout/5xx errors (default: 2). */
  maxRetries?: number;
  /** Base backoff delay in ms (default: 300). */
  retryDelayMs?: number;
}

function isRetryableStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function wait(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function executeSingleFetch(
  parsedUrl: URL,
  options: SafeFetchOptions
): Promise<{
  status: number;
  data: unknown;
  latencyMs: number;
}> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 10000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetch(parsedUrl.toString(), {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "NEXORA-Campaign-Dashboard/1.0",
        ...options.headers,
      },
      body: options.body,
      signal: controller.signal,
      cache: "no-store",
    });

    const latencyMs = Date.now() - startedAt;

    if (response.status === 401 || response.status === 403) {
      throw new ProviderApiError(
        `Authentication rejected by provider (HTTP ${response.status}). Check your stored credentials.`,
        "UNAUTHORIZED",
        response.status
      );
    }

    if (response.status === 429) {
      const retryAfter = response.headers.get("retry-after");
      throw new ProviderApiError(
        `Provider rate limit reached (HTTP 429)${retryAfter ? `. Retry after ${retryAfter}s.` : "."}`,
        "RATE_LIMITED",
        429
      );
    }

    if (!response.ok) {
      throw new ProviderApiError(
        `Provider returned HTTP ${response.status}.`,
        "HTTP_ERROR",
        response.status
      );
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new ProviderApiError(
        "Provider returned a non-JSON response payload.",
        "PARSE_ERROR",
        response.status
      );
    }

    return { status: response.status, data, latencyMs };
  } catch (err) {
    if (err instanceof ProviderApiError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new ProviderApiError(
        `Provider request timed out after ${timeoutMs}ms.`,
        "TIMEOUT"
      );
    }
    throw new ProviderApiError(
      "Network error while contacting provider endpoint. Verify base URL and connectivity.",
      "NETWORK_ERROR"
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function safeProviderFetch(options: SafeFetchOptions): Promise<{
  status: number;
  data: unknown;
  latencyMs: number;
}> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(options.url);
    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      throw new Error("Unsupported protocol");
    }
  } catch {
    throw new ProviderApiError("Invalid provider API URL.", "INVALID_URL");
  }

  const maxRetries = Math.max(0, Math.min(options.maxRetries ?? 2, 3));
  const retryDelayMs = options.retryDelayMs ?? 300;
  let lastError: ProviderApiError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await executeSingleFetch(parsedUrl, options);
    } catch (err) {
      const apiErr =
        err instanceof ProviderApiError
          ? err
          : new ProviderApiError("Network error while contacting provider endpoint.", "NETWORK_ERROR");
      lastError = apiErr;

      const isTransient =
        apiErr.code === "TIMEOUT" ||
        apiErr.code === "NETWORK_ERROR" ||
        (apiErr.code === "HTTP_ERROR" &&
          apiErr.httpStatus !== undefined &&
          isRetryableStatus(apiErr.httpStatus));

      if (!isTransient || attempt === maxRetries) {
        throw apiErr;
      }

      await wait(retryDelayMs * 2 ** attempt);
    }
  }

  throw lastError ?? new ProviderApiError("Provider request failed.", "NETWORK_ERROR");
}

export function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

export function isLocalMockEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.NEXORA_ENABLE_MOCK_ADAPTERS === "true"
  );
}
