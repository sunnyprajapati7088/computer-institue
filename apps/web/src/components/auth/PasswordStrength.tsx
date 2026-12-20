"use client";

import { cn } from "@/lib/cn";

/** 0–4: length ≥ 8, letter + number, mixed case, symbol / length ≥ 12. Advice only; the schema decides. */
export function passwordScore(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) s++;
  return pw.length < 8 ? Math.min(s, 1) : s;
}

const LABELS = ["Too short", "Weak", "Fair", "Good", "Strong"] as const;
const BAR = ["bg-danger-600", "bg-danger-600", "bg-warning-700", "bg-brand-600", "bg-success-700"] as const;

/** Strength meter + rule hint under a new-password field (announced politely). */
export function PasswordStrength({ password, id }: { password: string; id?: string }) {
  const score = passwordScore(password);
  return (
    <div id={id} className="space-y-1.5">
      <div aria-hidden="true" className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={cn("h-1.5 rounded-full", password && score >= n ? BAR[score] : "bg-muted")} />
        ))}
      </div>
      <p className="text-sm text-ink-soft" aria-live="polite">
        {password ? (
          <>
            Strength: <span className="font-semibold text-ink">{LABELS[score]}</span>.{" "}
          </>
        ) : null}
        At least 8 characters with a letter and a number. Longer, with capitals and symbols, is stronger.
      </p>
    </div>
  );
}
