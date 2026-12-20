"use client";

import { useSession } from "@/lib/session";

/** Role of the signed-in user from GET /auth/me (AdminShell loads it). null while loading. */
export function useRole(): "ADMIN" | "STAFF" | "STUDENT" | null {
  const { me } = useSession("none");
  return me?.role ?? null;
}

export const useIsAdmin = () => useRole() === "ADMIN";
