import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderApiError, safeProviderFetch } from "@/lib/providers/http-client";

describe("safeProviderFetch retry & error handling (zero-DB)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects non-HTTP(S) URLs immediately with INVALID_URL", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(
      safeProviderFetch({ url: "ftp://example.test/api" })
    ).rejects.toMatchObject({ code: "INVALID_URL" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("retries transient HTTP 503 and succeeds when the next attempt returns 200", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ balance: 120 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );

    const res = await safeProviderFetch({
      url: "https://provider.example.test/v1/balance",
      maxRetries: 2,
      retryDelayMs: 0,
    });

    expect(res.status).toBe(200);
    expect(res.data).toEqual({ balance: 120 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("does NOT retry HTTP 401 authentication errors", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("Unauthorized", { status: 401 }));

    await expect(
      safeProviderFetch({
        url: "https://provider.example.test/v1/balance",
        maxRetries: 2,
        retryDelayMs: 0,
      })
    ).rejects.toThrow(ProviderApiError);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("does NOT retry HTTP 429 rate-limit errors", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response("Too Many Requests", {
          status: 429,
          headers: { "retry-after": "30" },
        })
      );

    await expect(
      safeProviderFetch({
        url: "https://provider.example.test/v1/balance",
        maxRetries: 2,
        retryDelayMs: 0,
      })
    ).rejects.toMatchObject({ code: "RATE_LIMITED", httpStatus: 429 });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
