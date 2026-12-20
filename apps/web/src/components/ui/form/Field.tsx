"use client";

import { createContext, useContext, useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "../Icon";

export interface FieldControlProps {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
  "aria-required"?: true;
}

interface FieldContextValue {
  controlProps: FieldControlProps;
  invalid: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** Props a control should spread to be wired to its Field (id, aria-invalid, aria-describedby). */
export function useFieldControl(): FieldContextValue | null {
  return useContext(FieldContext);
}

export interface FieldProps {
  label: ReactNode;
  /** Hindi label shown next to the English one. */
  labelHi?: string;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  /** Use a provided id (e.g. to link from an error summary); otherwise one is generated. */
  id?: string;
  className?: string;
  /** Hide the visible label (still read by screen readers). */
  hideLabel?: boolean;
  children: ReactNode;
}

/**
 * Label + control + hint + error. The child control (Input, Select, …) reads the context and gets
 * a matching id, aria-invalid and aria-describedby, so the wiring cannot be forgotten.
 */
export function Field({ label, labelHi, hint, error, required, id, className, hideLabel, children }: FieldProps) {
  const autoId = useId();
  const controlId = id ?? `f${autoId.replace(/:/g, "")}`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const value: FieldContextValue = {
    invalid: Boolean(error),
    controlProps: {
      id: controlId,
      ...(error ? { "aria-invalid": true as const } : {}),
      ...(describedBy ? { "aria-describedby": describedBy } : {}),
      ...(required ? { "aria-required": true as const } : {}),
    },
  };

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={controlId} className={cn("block text-sm font-semibold text-navy-900", hideLabel && "sr-only")}>
        {label}
        {labelHi ? (
          <span lang="hi" className="ml-1.5 font-normal text-ink-soft">
            ({labelHi})
          </span>
        ) : null}
        {required ? (
          <>
            <span aria-hidden="true" className="ml-0.5 text-danger-600">
              *
            </span>
            <span className="sr-only"> (required)</span>
          </>
        ) : null}
      </label>
      <FieldContext.Provider value={value}>{children}</FieldContext.Provider>
      {hint ? (
        <p id={hintId} className="text-sm text-ink-soft">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-danger-700">
          <Icon name="xCircle" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Shared visual style for text-like controls (44px+ tall, 16px text to avoid iOS zoom). */
export const controlClasses = (invalid: boolean, className?: string) =>
  cn(
    "block w-full min-h-11 rounded-md border bg-surface px-3.5 py-2.5 text-base text-ink shadow-xs",
    "placeholder:text-ink-soft/70 transition-[border-color,box-shadow] duration-150",
    "focus:outline-none focus-visible:outline-none focus:border-brand-600 focus:shadow-focus",
    "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70",
    invalid ? "border-danger-600" : "border-border-strong",
    className,
  );
