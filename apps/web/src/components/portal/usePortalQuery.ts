"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet, isApiRequestError } from "@/lib/api";
import { hardNavigate } from "@/lib/navigation";
import { loginUrl } from "@/lib/redirect";
import { clearSession } from "@/lib/session";

/** Session rejected by the API (expired, logged out elsewhere): go to /login and come back here afterwards. */
export function redirectToLogin() {
  clearSession();
  hardNavigate(loginUrl(`${window.location.pathname}${window.location.search}`, { session: "expired" }));
}

export const isUnauthenticated = (err: unknown) => isApiRequestError(err) && err.status === 401;

export const isForbidden = (err: unknown) => isApiRequestError(err) && err.status === 403;

export interface PortalQuery<T> {
  data: T | null;
  error: string | null;
  /** HTTP status of the last error (403 → "no access", 404 → "not found"), or null. */
  errorStatus: number | null;
  loading: boolean;
  reload: () => void;
  setData: (d: T) => void;
}

/**
 * GET a portal resource. 401 → redirect to login (with ?next=); other errors are shown with a retry.
 * `path: null` waits (e.g. until filters have been read from the URL).
 */
export function usePortalQuery<T>(path: string | null): PortalQuery<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  // A new path (e.g. another page of a list) shows the loading state again; the old data stays until it arrives.
  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) {
    setPrevPath(path);
    setLoading(true);
  }

  useEffect(() => {
    if (path === null) return;
    const ctrl = new AbortController();
    apiGet<T>(path, { signal: ctrl.signal })
      .then((d) => {
        setData(d);
        setError(null);
        setErrorStatus(null);
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        if (isUnauthenticated(err)) return redirectToLogin();
        setErrorStatus(isApiRequestError(err) ? err.status : null);
        setError(isApiRequestError(err) ? err.message : "Could not load your details. Please try again.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [path, tick]);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setTick((t) => t + 1);
  }, []);

  return { data, error, errorStatus, loading, reload, setData };
}
