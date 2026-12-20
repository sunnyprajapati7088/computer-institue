"use client";

import { useEffect, useRef } from "react";
import { Alert } from "@/components/ui/Alert";

/** Success notice that takes focus when it appears (so keyboard and screen-reader users hear it). */
export function Notice({ message, tone = "success" }: { message: string | null; tone?: "success" | "error" | "info" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) ref.current?.focus();
  }, [message]);
  if (!message) return null;
  return (
    <div ref={ref} tabIndex={-1} className="focus:outline-none" data-testid="notice">
      <Alert tone={tone}>{message}</Alert>
    </div>
  );
}
