"use client";

import type { NotificationListDto } from "@vc/shared";
import { useSyncExternalStore } from "react";
import { apiGet } from "./api";

/**
 * Unread notification count for the student portal (menu badge + dashboard). null = not known yet.
 * Set from GET /me/dashboard (DashboardDto.unreadNotifications) or GET /me/notifications (unread), and lowered
 * when the student reads them.
 */
let unread: number | null = null;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

export const unreadStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  get: () => unread,
  getServer: () => null,
  set(n: number | null) {
    const next = n === null ? null : Math.max(0, Math.floor(n));
    if (next === unread) return;
    unread = next;
    listeners.forEach((l) => l());
  },
};

export const useUnreadCount = () => useSyncExternalStore(unreadStore.subscribe, unreadStore.get, unreadStore.getServer);

/** Loads the count once (GET /me/notifications?limit=1) unless a page already set it. Errors are ignored (no badge). */
export function loadUnreadCount(): Promise<void> {
  if (unread !== null) return Promise.resolve();
  pending ??= apiGet<NotificationListDto>("/me/notifications", { query: { page: 1, limit: 1 }, slowAfterMs: 120_000 })
    .then((r) => {
      if (unread === null) unreadStore.set(r.unread);
    })
    .catch(() => undefined)
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** Test helper. */
export function resetUnreadForTests() {
  unread = null;
  pending = null;
}
