"use client";

import type { Ref, SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "../Icon";
import { controlClasses, useFieldControl } from "./Field";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  ref?: Ref<HTMLSelectElement>;
  options?: readonly (SelectOption | string)[];
  placeholder?: string;
}

export function Select({ className, options, placeholder, children, ...rest }: SelectProps) {
  const field = useFieldControl();
  return (
    <div className="relative">
      <select
        {...field?.controlProps}
        className={controlClasses(Boolean(field?.invalid), cn("appearance-none pr-10", className))}
        {...rest}
      >
        {placeholder ? (
          <option value="" disabled>
            {placeholder}
          </option>
        ) : null}
        {options?.map((o) => {
          const opt = typeof o === "string" ? { value: o, label: o } : o;
          return (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          );
        })}
        {children}
      </select>
      <Icon
        name="chevronDown"
        size={18}
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-soft"
      />
    </div>
  );
}
