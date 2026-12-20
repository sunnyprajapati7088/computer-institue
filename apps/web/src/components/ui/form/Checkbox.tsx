"use client";

import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "../Icon";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  ref?: Ref<HTMLInputElement>;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
}

/** Self-contained checkbox with its own label, hint and error (e.g. Aadhaar consent, Remember me). */
export function Checkbox({ label, hint, error, id, className, required, ...rest }: CheckboxProps) {
  const autoId = useId();
  const inputId = id ?? `c${autoId.replace(/:/g, "")}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("space-y-1", className)}>
      <div className="flex items-start gap-3">
        {/* 44px tap area around the 20px box: a label, so a tap anywhere in it toggles the box */}
        <label htmlFor={inputId} className="-m-3 flex size-11 shrink-0 cursor-pointer items-center justify-center">
          <input
            id={inputId}
            type="checkbox"
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              "size-5 rounded border-border-strong accent-brand-600",
              error && "outline-2 outline-danger-600",
            )}
            {...rest}
          />
        </label>
        <label htmlFor={inputId} className="cursor-pointer pt-px text-sm leading-6 text-ink">
          {label}
          {required ? (
            <span aria-hidden="true" className="ml-0.5 text-danger-600">
              *
            </span>
          ) : null}
        </label>
      </div>
      {hint ? (
        <p id={hintId} className="pl-8 text-sm text-ink-soft">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 pl-8 text-sm font-medium text-danger-700">
          <Icon name="xCircle" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
