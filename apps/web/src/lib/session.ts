"use client";

import type { MeDto } from "@vc/shared";
import { useEffect, useSyncExternalStore } from "react";
import { DEFAULT_TIMEOUT_MS, apiGet, apiPost, isApiRequestError } from "./api";

/**
 * Client-side view of the login session. The real session is the httpOnly `vc_session` cookie (set by the API
 * through the same-origin /api proxy); the browser never sees or stores a token.
 *
 * To keep public pages static and avoid an API call (and a cold-start wait) for every visitor, the header only
 * asks GET /auth/me when this browser has a "signed in" hint in localStorage (a boolean, not a credential).
 * The hint is set on login / registration and cleared on logout or a 401.
 */

export type SessionStatus = "unknown" | "loading" | "authenticated" | "anonymous";

export interface SessionState {
  status: SessionStatus;
  me: MeDto | null;
}

export const SIGNED_IN_HINT_KEY = "vc_signed_in";

const UNKNOWN: SessionState = { status: "unknown", me: null };
let state: SessionState = UNKNOWN;
let pending: Promise<SessionResult> | null = null;
const listeners = new Set<() => void>();

const set = (next: SessionState) => {
  state = next;
  listeners.forEach((l) => l());
};

export const sessionStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get: () => state,
  getServer: () => UNKNOWN,
};

export function hasSignedInHint(): boolean {
  try {
    return window.localStorage.getItem(SIGNED_IN_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function setHint(on: boolean) {
  try {
    if (on) window.localStorage.setItem(SIGNED_IN_HINT_KEY, "1");
    else window.localStorage.removeItem(SIGNED_IN_HINT_KEY);
  } catch {
    /* storage blocked: the header just shows Register / Login */
  }
}

/** After login / registration (the API already set the cookie). */
export function setSession(me: MeDto) {
  setHint(true);
  set({ status: "authenticated", me });
}

/** Merge changes (new photo, edited name) into the signed-in user. */
export function patchSession(patch: Partial<MeDto>) {
  if (state.me) set({ status: "authenticated", me: { ...state.me, ...patch } });
}

export function clearSession() {
  setHint(false);
  set({ status: "anonymous", me: null });
}

export type SessionResult = { me: MeDto } | { me: null; unauthenticated: boolean; error?: unknown };

/** GET /auth/me (one request at a time). 401 → anonymous + hint cleared; other errors keep the hint. */
export function loadSession(): Promise<SessionResult> {
  pending ??= (async (): Promise<SessionResult> => {
    if (state.status !== "authenticated") set({ status: "loading", me: state.me });
    try {
      // Never trips the global "waking up the server" banner: the header check is background work.
      const me = await apiGet<MeDto>("/auth/me", { slowAfterMs: DEFAULT_TIMEOUT_MS + 1000 });
      setSession(me);
      return { me };
    } catch (error) {
      const unauthenticated = isApiRequestError(error) && error.status === 401;
      if (unauthenticated) clearSession();
      else set({ status: "anonymous", me: null });
      return { me: null, unauthenticated, error };
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** POST /auth/logout; the local state is cleared even if the API cannot be reached. */
export async function logout(): Promise<void> {
  try {
    await apiPost("/auth/logout");
  } catch {
    /* cookie may already be gone; nothing else to do */
  } finally {
    clearSession();
  }
}

/** Test helper. */
export function resetSessionForTests() {
  state = UNKNOWN;
  pending = null;
}

/**
 * Current session for UI. With `check: "hint"` (header) it asks the API only when the hint is set;
 * with `check: "always"` (portal) it always verifies with the API.
 */
export function useSession(check: "hint" | "always" | "none" = "hint"): SessionState {
  const snap = useSyncExternalStore(sessionStore.subscribe, sessionStore.get, sessionStore.getServer);

  useEffect(() => {
    if (check === "none") return;
    const current = sessionStore.get();
    if (current.status === "loading") return;
    if (check === "always") {
      if (current.status !== "authenticated") void loadSession();
      return;
    }
    if (current.status !== "unknown") return;
    if (hasSignedInHint()) void loadSession();
    else set({ status: "anonymous", me: null });
  }, [check]);

  // Another tab logged in or out.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== SIGNED_IN_HINT_KEY) return;
      if (e.newValue === "1") void loadSession();
      else set({ status: "anonymous", me: null });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return snap;
}
