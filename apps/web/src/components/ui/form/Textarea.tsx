"use client";

import type { Ref, TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { controlClasses, useFieldControl } from "./Field";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ className, rows = 4, ...rest }: TextareaProps) {
  const field = useFieldControl();
  return (
    <textarea
      rows={rows}
      {...field?.controlProps}
      className={controlClasses(Boolean(field?.invalid), cn("resize-y", className))}
      {...rest}
    />
  );
}
