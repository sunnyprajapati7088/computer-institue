"use client";

import type { InputHTMLAttributes, Ref } from "react";
import { controlClasses, useFieldControl } from "./Field";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>;
}

export function Input({ className, ...rest }: InputProps) {
  const field = useFieldControl();
  return <input {...field?.controlProps} className={controlClasses(Boolean(field?.invalid), className)} {...rest} />;
}
