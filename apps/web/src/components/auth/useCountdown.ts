"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Seconds left before an action is allowed again (used for "Resend code in 0:45"); restart(sec) starts over.
 * Counts down once per second; no clock is read while rendering, so pages using it stay prerenderable.
 */
export function useCountdown(initialSec = 0) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil(initialSec)));
  const running = left > 0;

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => clearInterval(t);
  }, [running]);

  const restart = useCallback((sec: number) => setLeft(Math.max(0, Math.ceil(sec))), []);
  return { left, restart };
}

export const formatSeconds = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
