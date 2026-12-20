"use client";

import { OTP_RULES, forgotPasswordSchema, resetPasswordSchema, verifyResetCodeSchema } from "@vc/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SlowNotice } from "@/components/forms/SlowNotice";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input, PasswordInput } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPost, isApiRequestError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { focusFirstInvalid, submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { CodeField } from "./CodeField";
import { PasswordStrength } from "./PasswordStrength";
import { formatSeconds, useCountdown } from "./useCountdown";

type Step = 1 | 2 | 3;
const STEPS = ["Email", "Verify code", "New password"] as const;

function Steps({ step }: { step: Step }) {
  return (
    <ol className="mb-6 grid grid-cols-3 gap-2 text-sm" aria-label="Progress">
      {STEPS.map((label, i) => {
        const n = (i + 1) as Step;
        const state = n < step ? "done" : n === step ? "current" : "todo";
        return (
          <li key={label} aria-current={state === "current" ? "step" : undefined} className="space-y-1.5">
            <span className={cn("block h-1.5 rounded-full", state === "todo" ? "bg-muted" : "bg-brand-600")} />
            <span className={cn("block", state === "current" ? "font-semibold text-navy-900" : "text-ink-soft")}>
              <span className="sr-only">{state === "done" ? "Completed: " : state === "current" ? "Current: " : ""}</span>
              {n}. {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Forgot password on one page: 1) email → code, 2) verify code, 3) new password → /login?reset=1. */
export function ForgotPasswordFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const { left, restart } = useCountdown(0);

  const fail = (form: HTMLFormElement | null, err: unknown) => {
    if (isApiRequestError(err) && err.fields) {
      setErrors(err.fields);
      focusFirstInvalid(form, err.fields);
    }
    setFormError(submitErrorMessage(err));
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setFormError(null);
    setNotice(null);
    try {
      await fn();
    } finally {
      setBusy(false);
      setSlow(false);
    }
  };

  async function sendCode(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    if (busy) return;
    const form = e?.currentTarget ?? null;
    const raw = form ? String(new FormData(form).get("email") ?? "") : email;
    const parsed = forgotPasswordSchema.safeParse({ email: raw });
    if (!parsed.success) {
      const next = zodFieldErrors(parsed.error);
      setErrors(next);
      focusFirstInvalid(form, next);
      return;
    }
    setErrors({});
    await run(async () => {
      try {
        await apiPost("/auth/password/forgot", parsed.data, { onSlow: setSlow });
        setEmail(parsed.data.email);
        setCode("");
        restart(OTP_RULES.resendAfterSeconds);
        setStep(2);
        setNotice(`If ${parsed.data.email} is registered with us, a 6-digit code has been sent to it.`);
      } catch (err) {
        if (isApiRequestError(err) && err.code === "RATE_LIMITED") restart(err.retryAfterSec ?? OTP_RULES.resendAfterSeconds);
        fail(form, err);
      }
    });
  }

  async function verifyCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const parsed = verifyResetCodeSchema.safeParse({ email, code });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      form.querySelector<HTMLInputElement>('input[inputmode="numeric"]')?.focus();
      return;
    }
    setErrors({});
    await run(async () => {
      try {
        await apiPost("/auth/password/verify", parsed.data, { onSlow: setSlow });
        setStep(3);
      } catch (err) {
        fail(form, err);
        if (isApiRequestError(err) && err.fields?.code) form.querySelector<HTMLInputElement>('input[inputmode="numeric"]')?.focus();
      }
    });
  }

  async function resetPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const parsed = resetPasswordSchema.safeParse({
      email,
      code,
      password: fd.get("password") ?? "",
      confirmPassword: fd.get("confirmPassword") ?? "",
    });
    if (!parsed.success) {
      const next = zodFieldErrors(parsed.error);
      setErrors(next);
      focusFirstInvalid(form, next);
      return;
    }
    setErrors({});
    await run(async () => {
      try {
        await apiPost("/auth/password/reset", parsed.data, { onSlow: setSlow });
        router.replace("/login?reset=1");
      } catch (err) {
        if (isApiRequestError(err) && err.fields?.code) {
          // Code expired in the meantime: back to step 2.
          setStep(2);
          setCode("");
          setErrors({ code: err.fields.code });
          setFormError("Your code has expired. Please ask for a new one.");
          return;
        }
        fail(form, err);
      }
    });
  }

  return (
    <div>
      <Steps step={step} />
      {notice ? <Alert tone="success" className="mb-5">{notice}</Alert> : null}

      <form method="post" noValidate onSubmit={sendCode} hidden={step !== 1} className="space-y-5">
        <p className="text-ink-soft">We will email you a 6-digit code to verify your account, then you can set a new password.</p>
        <Field label="Registered Email" labelHi="पंजीकृत ईमेल" required error={step === 1 ? errors.email : undefined}>
          <Input name="email" type="email" autoComplete="email" maxLength={120} />
        </Field>
        {step === 1 && formError ? <Alert tone="error">{formError}</Alert> : null}
        <Button type="submit" size="lg" loading={busy && step === 1}>
          {busy && step === 1 ? "Sending…" : "Send code"}
        </Button>
      </form>

      {step === 2 ? (
        <form method="post" noValidate onSubmit={verifyCode} className="space-y-5">
          <CodeField label="Verification Code" value={code} onChange={setCode} error={errors.code} autoFocus />
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="submit" size="lg" loading={busy}>
              {busy ? "Checking…" : "Verify Code"}
            </Button>
            <Button type="button" variant="outline" disabled={left > 0 || busy} onClick={() => void sendCode()}>
              {left > 0 ? `Resend code in ${formatSeconds(left)}` : "Resend code"}
            </Button>
          </div>
          <button
            type="button"
            onClick={() => {
              setStep(1);
              setErrors({});
              setFormError(null);
              setNotice(null);
            }}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"
          >
            <Icon name="chevronLeft" size={16} />
            Use a different email
          </button>
        </form>
      ) : null}

      {step === 3 ? (
        <form method="post" noValidate onSubmit={resetPassword} className="space-y-5">
          <p className="text-ink-soft">Code verified. Choose a new password for {email}.</p>
          <input type="hidden" name="email" value={email} autoComplete="username" />
          <Field label="New Password" labelHi="नया पासवर्ड" required error={errors.password}>
            <PasswordInput name="password" autoComplete="new-password" maxLength={72} autoFocus onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Confirm New Password" labelHi="नया पासवर्ड दोबारा" required error={errors.confirmPassword}>
            <PasswordInput name="confirmPassword" autoComplete="new-password" maxLength={72} />
          </Field>
          <PasswordStrength password={password} />
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <Button type="submit" size="lg" loading={busy}>
            {busy ? "Saving…" : "Reset password"}
          </Button>
        </form>
      ) : null}

      <SlowNotice show={slow} />
      <p className="mt-4 text-sm text-ink-soft">
        Remembered it?{" "}
        <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline">
          Back to Login
        </Link>
      </p>
    </div>
  );
}
