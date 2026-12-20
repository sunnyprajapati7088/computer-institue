"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * One URL filter: its default and (optionally) the values it may take. Unknown values fall back to the default.
 * `upper` upper-cases the value from the URL first (?status=pending works).
 */
export interface ParamSpec {
  default: string;
  allowed?: readonly string[];
  upper?: boolean;
}

export type ListParams = Record<string, string> & { q: string; page: string };

function read(spec: Record<string, ParamSpec>): ListParams {
  const p = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  for (const [key, s] of Object.entries(spec)) {
    let v = p.get(key) ?? s.default;
    if (s.upper) v = v.toUpperCase();
    if (s.allowed && !s.allowed.includes(v)) v = s.default;
    out[key] = v;
  }
  out.q = (p.get("q") ?? "").trim().slice(0, 80);
  out.page = String(Math.max(1, Math.floor(Number(p.get("page")) || 1)));
  return out as ListParams;
}

function write(spec: Record<string, ParamSpec>, params: ListParams) {
  const qs = new URLSearchParams();
  for (const [key, v] of Object.entries(params)) {
    if (key === "page" || key === "q") continue;
    if (v !== (spec[key]?.default ?? "")) qs.set(key, v);
  }
  if (params.q) qs.set("q", params.q);
  if (Number(params.page) > 1) qs.set("page", params.page);
  const s = qs.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${s ? `?${s}` : ""}`);
}

/**
 * List filters kept in the address bar (shareable; dashboard links like /admin/enquiries?status=NEW work, and Back
 * from a detail page restores the list). `q` and `page` are always included. null until read after mount.
 * Changing any filter except `page` goes back to page 1.
 */
export function useListParams(spec: Record<string, ParamSpec>) {
  const [params, setParams] = useState<ListParams | null>(null);
  const specKey = JSON.stringify(spec);

  useEffect(() => {
    const s = JSON.parse(specKey) as Record<string, ParamSpec>;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after mount
    setParams(read(s));
    const onPop = () => setParams(read(s));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [specKey]);

  const update = useCallback(
    (next: Partial<Record<string, string>>) => {
      if (!params) return;
      const merged = { ...params, ...next, page: next.page ?? "1" } as ListParams;
      write(JSON.parse(specKey) as Record<string, ParamSpec>, merged);
      setParams(merged);
    },
    [params, specKey],
  );

  return { params, update };
}

/**
 * API path for a list: `base?<filters>&q&page&limit`, skipping empty values and "ALL".
 * Pass `keys` to choose (and order) the filters that are sent.
 */
export function listApiPath(base: string, params: ListParams, limit: number, keys: readonly string[]): string {
  const qs = new URLSearchParams();
  for (const k of keys) {
    const v = params[k];
    if (v && v !== "ALL") qs.set(k, v);
  }
  if (params.q) qs.set("q", params.q);
  qs.set("page", params.page);
  qs.set("limit", String(limit));
  return `${base}?${qs}`;
}
