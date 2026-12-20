"use client";

import { OTP_RULES } from "@vc/shared";
import { Field, OtpInput } from "@/components/ui/form";

export interface CodeFieldProps {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  label?: string;
  hint?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}

/**
 * 6-digit code: one box per digit (paste the whole code into any box; the first box has
 * autocomplete="one-time-code" for SMS/email autofill), plus a hidden `code` input so the form data
 * and tests see one field named like the schema.
 */
export function CodeField({
  value,
  onChange,
  error,
  label = "Enter the 6-digit code sent to your email",
  hint = `The code is valid for ${OTP_RULES.expiresMinutes} minutes. Check your spam folder if you cannot find it.`,
  autoFocus,
  disabled,
}: CodeFieldProps) {
  return (
    <Field label={label} labelHi="ईमेल पर भेजा गया 6 अंकों का कोड" required error={error} hint={hint}>
      <OtpInput value={value} onChange={onChange} length={OTP_RULES.digits} autoFocus={autoFocus} disabled={disabled} />
      <input type="hidden" name="code" value={value} />
    </Field>
  );
}
