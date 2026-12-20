"use client";

import { LOGIN_RULES, loginSchema, type MeDto } from "@vc/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { SlowNotice } from "@/components/forms/SlowNotice";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, Input, PasswordInput } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { homeForRole } from "@/lib/admission";
import { apiPost, isApiRequestError } from "@/lib/api";
import { focusFirstInvalid, submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { safeNextPath } from "@/lib/redirect";
import { setSession } from "@/lib/session";

type Notice = { tone: "success" | "info"; text: string } | null;

/** Notices driven by the URL: ?reset=1 (after a password reset), ?session=expired, ?next= (came from the portal). */
function noticeFromUrl(params: URLSearchParams): Notice {
  if (params.get("reset") === "1") return { tone: "success", text: "Your password has been changed. Please log in with your new password." };
  if (params.get("session") === "expired") return { tone: "info", text: "Your session has ended. Please log in again." };
  if (params.get("next")) return { tone: "info", text: "Please log in to continue to your student portal." };
  return null;
}

/** Login → POST /auth/login (email or Registration ID + password + remember me) → ?next=, else /dashboard (students) or /admin (staff). */
export function LoginForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after mount
    setNotice(noticeFromUrl(new URLSearchParams(window.location.search)));
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const parsed = loginSchema.safeParse({
      userId: fd.get("userId") ?? "",
      password: fd.get("password") ?? "",
      remember: fd.get("remember") === "true",
    });
    setFormError(null);
    if (!parsed.success) {
      const next = zodFieldErrors(parsed.error);
      setErrors(next);
      focusFirstInvalid(form, next);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const me = await apiPost<MeDto>("/auth/login", parsed.data, { onSlow: setSlow });
      setSession(me);
      // Staff (ADMIN / STAFF) land in the admin area, students on their dashboard, unless a safe ?next= says otherwise.
      router.replace(safeNextPath(new URLSearchParams(window.location.search).get("next"), homeForRole(me.role)));
    } catch (err) {
      setSubmitting(false);
      if (isApiRequestError(err) && err.status === 401) {
        setFormError("The User ID or password is incorrect. Please check and try again.");
        const pw = form.elements.namedItem("password");
        if (pw instanceof HTMLInputElement) {
          pw.value = "";
          pw.focus();
        }
      } else if (isApiRequestError(err) && err.status === 429) {
        const mins = err.retryAfterSec ? Math.max(1, Math.ceil(err.retryAfterSec / 60)) : LOGIN_RULES.lockMinutes;
        setFormError(
          `Too many wrong attempts. For your safety this account is locked for about ${mins} minute${mins === 1 ? "" : "s"}. Try again later or reset your password.`,
        );
      } else {
        if (isApiRequestError(err) && err.fields) {
          setErrors(err.fields);
          focusFirstInvalid(form, err.fields);
        }
        setFormError(submitErrorMessage(err));
      }
    } finally {
      setSlow(false);
    }
  }

  return (
    <form ref={formRef} method="post" noValidate onSubmit={onSubmit} className="space-y-5">
      {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
      <Field label="User ID (Email or Student Registration ID)" labelHi="यूज़र आईडी" required error={errors.userId} hint="e.g. you@example.com or VCS26-000123">
        <Input name="userId" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={120} />
      </Field>
      <Field label="Password" labelHi="पासवर्ड" required error={errors.password}>
        <PasswordInput name="password" autoComplete="current-password" maxLength={72} />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Checkbox name="remember" value="true" label="Remember me" />
        <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline">
          Forgot Password?
        </Link>
      </div>

      {formError ? (
        <Alert tone="error">
          {formError}
          {formError.includes("locked") ? (
            <>
              {" "}
              <Link href="/forgot-password" className="font-semibold text-brand-700 underline">
                Reset password
              </Link>
            </>
          ) : null}
        </Alert>
      ) : null}

      <Button type="submit" size="lg" fullWidth loading={submitting} leftIcon={submitting ? undefined : <Icon name="logIn" size={18} />}>
        {submitting ? "Logging in…" : "Log in"}
      </Button>
      <SlowNotice show={slow} />
      <p className="text-center text-sm text-ink-soft">
        New student?{" "}
        <Link href="/register" className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline">
          Register here
        </Link>
      </p>
    </form>
  );
}
