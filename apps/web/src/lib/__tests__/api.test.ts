import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError, api, apiUrl, resetCsrfTokenForTests, serverWaking, toApiError } from "../api";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("api helper", () => {
  const fetchMock = vi.fn<typeof fetch>();

  const clearCsrfCookie = () => (document.cookie = "vc_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT");

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    resetCsrfTokenForTests();
    document.cookie = "vc_csrf=t0";
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    clearCsrfCookie();
  });

  it("builds same-origin /api/v1 URLs with a query string", () => {
    expect(apiUrl("courses")).toBe("/api/v1/courses");
    expect(apiUrl("/courses", { page: 2, q: "tally", x: undefined })).toBe("/api/v1/courses?page=2&q=tally");
  });

  it("sends JSON with credentials and returns parsed data", async () => {
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    const data = await api<{ ok: boolean }>("/enquiries", { body: { name: "Ravi" } });
    expect(data).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/enquiries");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(init?.body).toBe(JSON.stringify({ name: "Ravi" }));
  });

  it("sends the CSRF cookie value as a header on unsafe methods", async () => {
    document.cookie = "vc_csrf=abc123";
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await api("/auth/logout", { method: "POST" });
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get("x-csrf-token")).toBe("abc123");
    document.cookie = "vc_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("gets a CSRF token first when there is no cookie (also for multipart bodies)", async () => {
    clearCsrfCookie();
    fetchMock
      .mockResolvedValueOnce(json(200, { csrfToken: "tok-1" }))
      .mockResolvedValueOnce(json(201, { orderNo: "VCS/STM/2026/0001" }));
    const fd = new FormData();
    fd.append("customerName", "Ravi");
    await expect(api("/stamp-orders", { body: fd })).resolves.toEqual({ orderNo: "VCS/STM/2026/0001" });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/v1/auth/csrf", "/api/v1/stamp-orders"]);
    const headers = new Headers(fetchMock.mock.calls[1][1]?.headers);
    expect(headers.get("x-csrf-token")).toBe("tok-1");
    expect(headers.get("content-type")).toBeNull(); // browser sets the multipart boundary
    expect(fetchMock.mock.calls[1][1]?.body).toBe(fd);
  });

  it("fetches a CSRF token and retries once when the API answers CSRF_FAILED", async () => {
    fetchMock
      .mockResolvedValueOnce(json(403, { error: { code: "CSRF_FAILED", message: "Security token missing" } }))
      .mockResolvedValueOnce(json(200, { csrfToken: "fresh-token" }))
      .mockResolvedValueOnce(json(201, { ok: true }));
    await expect(api("/enquiries", { body: { a: 1 } })).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/v1/enquiries", "/api/v1/auth/csrf", "/api/v1/enquiries"]);
    expect(new Headers(fetchMock.mock.calls[2][1]?.headers).get("x-csrf-token")).toBe("fresh-token");
  });

  it("throws a typed error with field messages for a 422 ApiError body", async () => {
    fetchMock.mockResolvedValue(
      json(422, {
        error: {
          code: "VALIDATION_FAILED",
          message: "Please fix the highlighted fields",
          fields: { phone: "Enter a valid 10-digit mobile number" },
        },
      }),
    );
    const err = await api("/enquiries", { body: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    const e = err as ApiRequestError;
    expect(e.status).toBe(422);
    expect(e.code).toBe("VALIDATION_FAILED");
    expect(e.message).toBe("Please fix the highlighted fields");
    expect(e.fields).toEqual({ phone: "Enter a valid 10-digit mobile number" });
  });

  it("maps non-JSON error responses by status", async () => {
    const e1 = await toApiError(new Response("<html>Bad gateway</html>", { status: 502 }));
    expect(e1.code).toBe("INTERNAL");
    expect(e1.fields).toBeUndefined();
    const e2 = await toApiError(new Response("", { status: 429 }));
    expect(e2.code).toBe("RATE_LIMITED");
    expect(e2.message).toMatch(/Too many attempts/);
  });

  it("turns a network failure into a NETWORK error", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(api("/courses")).rejects.toMatchObject({ code: "NETWORK", status: 0 });
  });

  it("reports a slow request (server waking up) and clears it when done", async () => {
    vi.useFakeTimers();
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((r) => (resolve = r)));
    const onSlow = vi.fn();
    const p = api("/auth/me", { onSlow });

    await vi.advanceTimersByTimeAsync(3999);
    expect(onSlow).not.toHaveBeenCalled();
    expect(serverWaking.get()).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(onSlow).toHaveBeenLastCalledWith(true);
    expect(serverWaking.get()).toBe(true);

    resolve(json(200, { id: "1" }));
    await expect(p).resolves.toEqual({ id: "1" });
    expect(onSlow).toHaveBeenLastCalledWith(false);
    expect(serverWaking.get()).toBe(false);
  });
});
