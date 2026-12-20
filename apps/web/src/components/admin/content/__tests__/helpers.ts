import { configure } from "@testing-library/react";
import { vi, type Mock } from "vitest";
import { errorResponse, jsonResponse } from "@/test/forms";

/** These tests type a lot; give async queries more time when the whole suite runs in parallel. */
configure({ asyncUtilTimeout: 4000 });
export const SLOW = { timeout: 30_000 };

export type Handler = (init: RequestInit | undefined, url: string) => Response | Promise<Response>;

/** Routes "METHOD /path" (without /api/v1 and query) to handlers; an array answers call by call (last one repeats). */
export function routeFetch(routes: Record<string, Handler | Handler[]>) {
  const calls: Record<string, number> = {};
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const path = url.replace(/^\/api\/v1/, "").split("?")[0];
    const key = `${(init?.method ?? "GET").toUpperCase()} ${path}`;
    const h = routes[key];
    if (!h) return errorResponse(404, "NOT_FOUND", `No mock for ${key}`);
    const list = Array.isArray(h) ? h : [h];
    const n = calls[key] ?? 0;
    calls[key] = n + 1;
    return list[Math.min(n, list.length - 1)](init, url);
  };
}

export const ok = (body: unknown, status = 200): Handler => () => jsonResponse(status, body);
export const fail = (status: number, code: string, message: string, fields?: Record<string, string>): Handler => () => errorResponse(status, code, message, fields);

/** Calls of a fetch mock for "METHOD /path" (query ignored). */
export function callsTo(fetchMock: Mock<typeof fetch>, method: string, path: string) {
  return fetchMock.mock.calls.filter(([u, i]) => String(u).replace(/^\/api\/v1/, "").split("?")[0] === path && (i?.method ?? "GET").toUpperCase() === method);
}

export const jsonBody = (init: RequestInit | undefined) => JSON.parse(String(init?.body ?? "null")) as Record<string, unknown>;

/** URL.createObjectURL stand-in (jsdom has none) that keeps the blobs for assertions. */
export function stubObjectUrls() {
  const blobs: Blob[] = [];
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => {
        blobs.push(b);
        return `blob:mock/${blobs.length}`;
      }),
      revokeObjectURL: vi.fn(),
    }),
  );
  return blobs;
}
