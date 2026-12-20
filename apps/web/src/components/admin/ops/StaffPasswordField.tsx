"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";

const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?";

/** 16 random characters (no look-alikes such as O/0, l/1) from the browser's crypto RNG. */
export function generatePassword(length = 16): string {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CHARS[b % CHARS.length]).join("");
}

/** Staff password (≥ 12 characters) with show / hide and a "Generate" helper that fills and reveals a strong one. */
export function StaffPasswordField({ name, label, error }: { name: string; label: string; error?: string | null }) {
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} required error={error} hint="At least 12 characters. Share it with the person in person or by phone, not by email.">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Input
            name={name}
            type={visible ? "text" : "password"}
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={128}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="pr-12 font-mono"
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
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setValue(generatePassword());
            setVisible(true);
          }}
          data-testid="generate-password"
        >
          Generate
        </Button>
      </div>
    </Field>
  );
}
