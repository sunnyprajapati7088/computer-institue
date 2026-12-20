"use client";

import { useEffect, useRef, useState } from "react";
import { remainingMs, warningLevel } from "@/lib/exam";

/** How often the countdown is recomputed (the display shows whole seconds). */
export const CLOCK_TICK_MS = 250;

export interface ExamClock {
  /** Milliseconds left on the server's clock. */
  remaining: number;
  /** Polite screen-reader message, set only when 5 and 1 minutes are left. */
  announcement: string;
}

/**
 * Countdown to `deadlineAt` on the server's clock: remaining = deadline − (Date.now() + offset), where
 * offset = serverNow − Date.now() (see lib/exam.ts). Calls `onExpire` exactly once when it reaches 0
 * (also right away if the deadline has already passed).
 */
export function useExamClock({
  deadlineAt,
  offset,
  initialRemaining,
  onExpire,
}: {
  deadlineAt: string;
  offset: number;
  initialRemaining: number;
  onExpire: () => void;
}): ExamClock {
  const [remaining, setRemaining] = useState(initialRemaining);
  const [announcement, setAnnouncement] = useState("");
  const expireRef = useRef(onExpire);
  const firedRef = useRef(false);
  // Thresholds already passed when the page opened are not announced again.
  const levelRef = useRef(warningLevel(initialRemaining));

  useEffect(() => {
    expireRef.current = onExpire;
  });

  useEffect(() => {
    const tick = () => {
      const r = remainingMs(deadlineAt, offset, Date.now());
      setRemaining(r);
      const level = r > 0 ? warningLevel(r) : levelRef.current;
      if (level !== levelRef.current) {
        levelRef.current = level;
        if (level === 5) setAnnouncement("5 minutes left. Your answers are being saved.");
        if (level === 1) setAnnouncement("1 minute left. The exam will be submitted automatically when time runs out.");
      }
      if (r === 0 && !firedRef.current) {
        firedRef.current = true;
        expireRef.current();
      }
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, CLOCK_TICK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [deadlineAt, offset]);

  return { remaining, announcement };
}
