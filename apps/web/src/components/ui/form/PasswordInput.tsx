"use client";

import { useState } from "react";
import { Icon } from "../Icon";
import { Input, type InputProps } from "./Input";

export type PasswordInputProps = Omit<InputProps, "type">;

/** Password field with a show/hide toggle (44px button, announces its state via aria-pressed). */
export function PasswordInput({ className, autoComplete = "current-password", ...rest }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        className={`pr-12 ${className ?? ""}`}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-pressed={visible}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute top-0 right-0 flex size-11 items-center justify-center rounded-md text-ink-soft hover:text-navy-900"
      >
        <Icon name={visible ? "eyeOff" : "eye"} size={20} />
      </button>
    </div>
  );
}
