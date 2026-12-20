"use client";

import { changePasswordSchema } from "@vc/shared";
import { useState, type FormEvent } from "react";
import { PasswordStrength } from "@/components/auth/PasswordStrength";
import { SlowNotice } from "@/components/forms/SlowNotice";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, PasswordInput } from "@/components/ui/form";
import { apiPost, isApiRequestError } from "@/lib/api";
import { focusFirstInvalid, submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { isUnauthenticated, redirectToLogin } from "./usePortalQuery";

/** Change Password → POST /me/password {current, next, confirm}. */
export function ChangePasswordForm() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [pw, setPw] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const raw = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const parsed = changePasswordSchema.safeParse(raw);
    setFormError(null);
    setDone(false);
    if (!parsed.success) {
      const next = zodFieldErrors(parsed.error);
      if (next.current) next.current = "Enter your current password";
      setErrors(next);
      focusFirstInvalid(form, next);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await apiPost("/me/password", parsed.data, { onSlow: setSlow });
      form.reset();
      setPw("");
      setDone(true);
    } catch (err) {
      if (isUnauthenticated(err)) return redirectToLogin();
      if (isApiRequestError(err) && err.fields) {
        setErrors(err.fields);
        focusFirstInvalid(form, err.fields);
      }
      setFormError(submitErrorMessage(err));
    } finally {
      setBusy(false);
      setSlow(false);
    }
  }

  return (
    <form method="post" noValidate onSubmit={onSubmit} className="max-w-lg space-y-5">
      <input type="text" name="username" autoComplete="username" hidden readOnly aria-hidden="true" tabIndex={-1} />
      <Field label="Current Password" labelHi="वर्तमान पासवर्ड" required error={errors.current}>
        <PasswordInput name="current" autoComplete="current-password" maxLength={72} />
      </Field>
      <Field label="New Password" labelHi="नया पासवर्ड" required error={errors.next}>
        <PasswordInput name="next" autoComplete="new-password" maxLength={72} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <Field label="Confirm New Password" labelHi="नया पासवर्ड दोबारा" required error={errors.confirm}>
        <PasswordInput name="confirm" autoComplete="new-password" maxLength={72} />
      </Field>
      <PasswordStrength password={pw} />
      {done ? <Alert tone="success">Your password has been updated.</Alert> : null}
      {formError ? <Alert tone="error">{formError}</Alert> : null}
      <Button type="submit" loading={busy}>
        {busy ? "Updating…" : "Save new password"}
      </Button>
      <SlowNotice show={slow} />
    </form>
  );
}
