"use client";

import { verifyEmailSchema, type MeDto, type RegisterStartedDto } from "@vc/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { SlowNotice } from "@/components/forms/SlowNotice";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPost, isApiRequestError } from "@/lib/api";
import { focusFirstInvalid, submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { setSession } from "@/lib/session";
import { CodeField } from "./CodeField";
import { formatSeconds, useCountdown } from "./useCountdown";

export interface VerifyEmailStepProps {
  /** Email the code was sent to. Empty on /register/verify (typed by the student or read from ?email=). */
  email?: string;
  /** Show an email input (page reloaded / opened from a link) instead of the fixed address. */
  emailEditable?: boolean;
  /** Seconds before "Resend code" is allowed (RegisterStartedDto.resendAfterSec). */
  resendAfterSec?: number;
  /** Back to step 1 with everything the student typed still there. */
  onChangeEmail?: () => void;
  /** Fill the email from ?email= after mount (only if the box is still empty). */
  readEmailFromUrl?: boolean;
}

/** Step 2 of registration: 6-digit email code → POST /auth/register/verify → session → /dashboard. */
export function VerifyEmailStep({
  email: initialEmail = "",
  emailEditable = false,
  resendAfterSec = 0,
  onChangeEmail,
  readEmailFromUrl = false,
}: VerifyEmailStepProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [slow, setSlow] = useState(false);
  const { left, restart } = useCountdown(resendAfterSec);

  useEffect(() => {
    if (!readEmailFromUrl) return;
    const el = formRef.current?.elements.namedItem("email");
    const fromUrl = new URLSearchParams(window.location.search).get("email")?.trim().slice(0, 120);
    if (fromUrl && el instanceof HTMLInputElement && !el.value) el.value = fromUrl;
  }, [readEmailFromUrl]);

  const currentEmail = () => {
    const el = formRef.current?.elements.namedItem("email");
    return el instanceof HTMLInputElement ? el.value : initialEmail;
  };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    setFormError(null);
    setNotice(null);
    const parsed = verifyEmailSchema.safeParse({ email: currentEmail(), code });
    if (!parsed.success) {
      const next = zodFieldErrors(parsed.error);
      setErrors(next);
      if (next.code && !next.email) form.querySelector<HTMLInputElement>('input[inputmode="numeric"]')?.focus();
      else focusFirstInvalid(form, next);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const me = await apiPost<MeDto>("/auth/register/verify", parsed.data, { onSlow: setSlow });
      setSession(me);
      router.replace("/dashboard");
    } catch (err) {
      if (isApiRequestError(err) && err.fields) {
        setErrors(err.fields);
        if (err.fields.code) form.querySelector<HTMLInputElement>('input[inputmode="numeric"]')?.focus();
      }
      setFormError(
        isApiRequestError(err) && err.fields?.code ? "That code did not work. Check it, or ask for a new one." : submitErrorMessage(err),
      );
      setSubmitting(false);
    } finally {
      setSlow(false);
    }
  }

  async function resend() {
    if (resending || left > 0) return;
    const email = currentEmail();
    const check = verifyEmailSchema.shape.email.safeParse(email);
    setFormError(null);
    setNotice(null);
    if (!check.success) {
      setErrors({ email: check.error.issues[0]?.message ?? "Enter a valid email address" });
      return;
    }
    setResending(true);
    try {
      const res = await apiPost<RegisterStartedDto>("/auth/register/resend", { email: check.data }, { onSlow: setSlow });
      restart(res.resendAfterSec);
      setCode("");
      setErrors({});
      setNotice(`A new code has been sent to ${res.email}.`);
    } catch (err) {
      if (isApiRequestError(err) && err.code === "RATE_LIMITED") {
        restart(err.retryAfterSec ?? 60);
        setFormError("Please wait before asking for another code.");
      } else {
        if (isApiRequestError(err) && err.fields) setErrors(err.fields);
        setFormError(submitErrorMessage(err));
      }
    } finally {
      setResending(false);
      setSlow(false);
    }
  }

  return (
    <form ref={formRef} method="post" noValidate onSubmit={onSubmit} className="space-y-5" aria-labelledby="verify-title">
      <div className="space-y-2">
        <h2 id="verify-title" className="text-xl font-bold">
          Verify your email
          <span lang="hi" className="ml-2 text-base font-normal text-ink-soft">
            (ईमेल सत्यापन)
          </span>
        </h2>
        {emailEditable ? (
          <p className="text-ink-soft">Enter the email you registered with and the 6-digit code we sent to it.</p>
        ) : (
          <p className="text-ink-soft">
            We sent a 6-digit code to <strong className="break-all text-ink">{initialEmail}</strong>. Enter it below to
            create your account and get your Student Registration ID.
          </p>
        )}
      </div>

      {emailEditable ? (
        <Field label="Email Address" labelHi="ईमेल" required error={errors.email}>
          <Input name="email" type="email" autoComplete="email" maxLength={120} defaultValue={initialEmail} />
        </Field>
      ) : (
        <input type="hidden" name="email" value={initialEmail} />
      )}
      {!emailEditable && errors.email ? <Alert tone="error">{errors.email}</Alert> : null}

      <CodeField value={code} onChange={setCode} error={errors.code} autoFocus={!emailEditable} />

      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {formError ? <Alert tone="error">{formError}</Alert> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" loading={submitting} rightIcon={submitting ? undefined : <Icon name="arrowRight" size={18} />}>
          {submitting ? "Verifying…" : "Verify & Create Account"}
        </Button>
        <Button type="button" variant="outline" onClick={resend} disabled={left > 0 || resending}>
          {left > 0 ? `Resend code in ${formatSeconds(left)}` : resending ? "Sending…" : "Resend code"}
        </Button>
      </div>
      <SlowNotice show={slow} />

      <p className="text-sm text-ink-soft">
        {onChangeEmail ? (
          <button type="button" onClick={onChangeEmail} className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand-700 hover:underline">
            <Icon name="chevronLeft" size={16} />
            Wrong email? Change it
          </button>
        ) : (
          <Link href="/register" className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand-700 hover:underline">
            <Icon name="chevronLeft" size={16} />
            Start registration again
          </Link>
        )}
      </p>
    </form>
  );
}
