"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { useFieldControl } from "./Field";

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Group name read by screen readers when not used inside a Field. */
  label?: string;
}

/** 6-digit code entry: one box per digit, auto-advance, backspace to go back, paste the whole code. */
export function OtpInput({ value, onChange, length = 6, disabled, autoFocus, label = "Verification code" }: OtpInputProps) {
  const field = useFieldControl();
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");
  const invalid = Boolean(field?.invalid);

  const focusAt = (i: number) => refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();

  const setAt = (i: number, d: string) => {
    const next = digits.slice();
    next[i] = d;
    onChange(next.join("").slice(0, length));
  };

  const handleInput = (i: number, raw: string) => {
    const only = raw.replace(/\D/g, "");
    if (!only) return setAt(i, "");
    if (only.length > 1) {
      // Typed fast or autofilled several digits into one box.
      const merged = (digits.slice(0, i).join("") + only).slice(0, length);
      onChange(merged);
      focusAt(merged.length);
      return;
    }
    setAt(i, only);
    if (i < length - 1) focusAt(i + 1);
  };

  const handleKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) {
      e.preventDefault();
      setAt(i - 1, "");
      focusAt(i - 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusAt(i - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focusAt(i + 1);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    focusAt(pasted.length);
  };

  return (
    <div role="group" aria-label={field ? undefined : label} className="flex gap-1.5 sm:gap-3">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          id={i === 0 ? field?.controlProps.id : undefined}
          aria-describedby={field?.controlProps["aria-describedby"]}
          aria-invalid={invalid || undefined}
          aria-label={i === 0 && field ? undefined : `Digit ${i + 1} of ${length}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={length}
          autoFocus={autoFocus && i === 0}
          disabled={disabled}
          value={d}
          onChange={(e) => handleInput(i, e.target.value)}
          onKeyDown={(e) => handleKey(i, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
          className={cn(
            "h-12 w-full max-w-12 min-w-0 flex-1 rounded-md border bg-surface text-center font-heading text-xl font-semibold text-navy-900 tabular-nums sm:h-14 sm:max-w-14",
            "focus:border-brand-600 focus:shadow-focus focus:outline-none focus-visible:outline-none",
            invalid ? "border-danger-600" : "border-border-strong",
          )}
        />
      ))}
    </div>
  );
}
