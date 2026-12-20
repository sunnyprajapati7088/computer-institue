"use client";

import {
  STUDENT_PHOTO_FIELD,
  UPLOAD_LIMITS,
  registerSchema,
  type RegisterStartedDto,
} from "@vc/shared";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Honeypot } from "@/components/forms/Honeypot";
import { SlowNotice } from "@/components/forms/SlowNotice";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, FileInput, Input, PasswordInput, Select, Textarea, formatBytes, validateFile } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPost, isApiRequestError } from "@/lib/api";
import { focusFirstInvalid, submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { DEFAULT_STATE, GENDER_OPTIONS, INDIAN_STATES, todayIso } from "@/lib/india";
import { PasswordStrength } from "./PasswordStrength";
import { VerifyEmailStep } from "./VerifyEmailStep";

const MAX_PHOTO = formatBytes(UPLOAD_LIMITS.maxBytes);

function Group({ legend, legendHi, children }: { legend: string; legendHi?: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-5 sm:grid-cols-2">
      <legend className="mb-4 w-full border-b border-border pb-2 font-heading text-lg font-semibold text-navy-900">
        {legend}
        {legendHi ? (
          <span lang="hi" className="ml-2 text-sm font-normal text-ink-soft">
            ({legendHi})
          </span>
        ) : null}
      </legend>
      {children}
    </fieldset>
  );
}

/** The form's text fields as the schema expects them. */
function readRaw(fd: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;
  raw.aadhaarConsent = raw.aadhaarConsent === "true";
  if (raw.motherName === "") delete raw.motherName;
  return raw;
}

interface Started {
  email: string;
  resendAfterSec: number;
  /** Page was reloaded on step 2: the student types the email again. */
  fromUrl?: boolean;
}

/**
 * Student registration (site123 "Student Registration"): step 1 = details + photo + Aadhaar consent + password
 * → multipart POST /auth/register; step 2 (same page) = 6-digit email code. The step 1 form stays mounted
 * (only hidden) so "Change email" brings back everything the student typed, photo included.
 */
export function RegisterForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<ReactNode>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slow, setSlow] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [started, setStarted] = useState<Started | null>(null);

  useEffect(() => {
    // Date of birth cannot be in the future (set after mount: no clock reads while prerendering).
    const dob = formRef.current?.elements.namedItem("dob");
    if (dob instanceof HTMLInputElement) dob.max = todayIso();
    // Reloaded on step 2 (/register?step=verify&email=…): let the student enter the code again.
    const params = new URLSearchParams(window.location.search);
    if (params.get("step") === "verify") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after mount
      setStarted({ email: params.get("email")?.slice(0, 120) ?? "", resendAfterSec: 0, fromUrl: true });
    }
  }, []);

  function showStep2(s: Started | null) {
    setStarted(s);
    const url = s ? `/register?step=verify&email=${encodeURIComponent(s.email)}` : "/register";
    window.history.replaceState(window.history.state, "", url);
    if (!s) requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>('input[name="email"]')?.focus());
  }

  /** After a failed submit, re-check a field the student corrects so its message clears (or updates) right away. */
  function recheck(e: FormEvent<HTMLFormElement>) {
    const target = e.target as HTMLInputElement;
    const name = target.name;
    if (!name || name === STUDENT_PHOTO_FIELD || !(name in errors)) return;
    const raw = readRaw(new FormData(e.currentTarget));
    delete raw.website;
    const parsed = registerSchema.safeParse(raw);
    const now: FieldErrors = parsed.success ? {} : zodFieldErrors(parsed.error);
    if ((name === "password" || name === "confirmPassword") && !now.confirmPassword && raw.confirmPassword && raw.password !== raw.confirmPassword) {
      now.confirmPassword = "Passwords do not match";
    }
    const related = name === "password" ? ["password", "confirmPassword"] : [name];
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of related) {
        if (!(key in prev)) continue;
        if (now[key]) next[key] = now[key];
        else delete next[key];
      }
      return next;
    });
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const raw = readRaw(fd);
    const honeypot = typeof raw.website === "string" ? raw.website : "";
    delete raw.website;

    // A file picked before the page finished loading never reached onFileChange: take it from the form.
    const fromForm = fd.get(STUDENT_PHOTO_FIELD);
    const picked = photo ?? (fromForm instanceof File && fromForm.size > 0 ? fromForm : null);
    const photoProblem = picked ? validateFile(picked) : "Please upload your photograph";

    setFormError(null);
    const parsed = registerSchema.safeParse(raw);
    const next: FieldErrors = parsed.success ? {} : zodFieldErrors(parsed.error);
    if (photoProblem) next[STUDENT_PHOTO_FIELD] = photoProblem;
    // The schema's "passwords match" check only runs once every other field is valid; show it right away.
    if (!next.confirmPassword && raw.confirmPassword && raw.password !== raw.confirmPassword) {
      next.confirmPassword = "Passwords do not match";
    }
    if (!parsed.success || !picked || photoProblem) {
      setErrors(next);
      focusFirstInvalid(form, next);
      setFormError("Please correct the highlighted fields.");
      return;
    }
    setErrors({});

    const body = new FormData();
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined && v !== "") body.append(k, String(v));
    }
    body.append(STUDENT_PHOTO_FIELD, picked);
    if (honeypot) body.append("website", honeypot);

    setSubmitting(true);
    try {
      const res = await apiPost<RegisterStartedDto>("/auth/register", body, { onSlow: setSlow });
      showStep2({ email: res.email, resendAfterSec: res.resendAfterSec });
    } catch (err) {
      let fields: FieldErrors = isApiRequestError(err) && err.fields ? { ...err.fields } : {};
      let message: ReactNode = submitErrorMessage(err);
      if (isApiRequestError(err)) {
        if (err.code === "PAYLOAD_TOO_LARGE") {
          fields = { ...fields, [STUDENT_PHOTO_FIELD]: `The photo is too large. Maximum size is ${MAX_PHOTO}.` };
          message = "Please choose a smaller photo.";
        } else if (err.code === "UNSUPPORTED_MEDIA") {
          fields = { ...fields, [STUDENT_PHOTO_FIELD]: "Please upload a JPG, PNG or WEBP photo." };
          message = "Please check the photo.";
        } else if (err.code === "CONFLICT") {
          fields = {
            ...fields,
            ...(Object.keys(fields).length ? {} : { email: "This email is already registered." }),
          };
          message = (
            <>
              {fields.aadhaar && !fields.email ? "This Aadhaar number is already registered." : "An account with these details already exists."}{" "}
              <Link href="/login" className="font-semibold text-brand-700 underline">
                Login
              </Link>{" "}
              or{" "}
              <Link href="/forgot-password" className="font-semibold text-brand-700 underline">
                reset your password
              </Link>
              .
            </>
          );
        }
      }
      setErrors(fields);
      focusFirstInvalid(form, fields);
      setFormError(message);
    } finally {
      setSubmitting(false);
      setSlow(false);
    }
  }

  return (
    <>
      {started ? (
        <VerifyEmailStep
          key={`${started.email}-${started.resendAfterSec}`}
          email={started.email}
          emailEditable={started.fromUrl}
          resendAfterSec={started.resendAfterSec}
          onChangeEmail={() => showStep2(null)}
        />
      ) : null}

      <form
        ref={formRef}
        method="post"
        noValidate
        onSubmit={onSubmit}
        onBlur={recheck}
        onChange={(e) => {
          // Checkboxes and selects have no "typing": re-check them as soon as they change.
          const t = e.target as unknown as HTMLInputElement;
          if (t.type === "checkbox" || t.tagName === "SELECT") recheck(e);
        }}
        hidden={Boolean(started)}
        className="space-y-8"
        aria-describedby="register-note"
      >
        <Group legend="Personal Details" legendHi="व्यक्तिगत विवरण">
          <Field label="Full Name" labelHi="पूरा नाम" required error={errors.fullName}>
            <Input name="fullName" autoComplete="name" maxLength={80} />
          </Field>
          <Field label="Father's Name" labelHi="पिता का नाम" required error={errors.fatherName}>
            <Input name="fatherName" maxLength={80} />
          </Field>
          <Field label="Mother's Name" labelHi="माता का नाम" error={errors.motherName}>
            <Input name="motherName" maxLength={80} />
          </Field>
          <Field label="Date of Birth" labelHi="जन्म तिथि" required error={errors.dob}>
            <Input name="dob" type="date" autoComplete="bday" min="1940-01-01" />
          </Field>
          <Field label="Gender" labelHi="लिंग" required error={errors.gender}>
            <Select name="gender" defaultValue="" placeholder="Select gender" options={GENDER_OPTIONS} />
          </Field>
        </Group>

        <Group legend="Contact & Address" legendHi="संपर्क और पता">
          <Field label="Mobile Number" labelHi="मोबाइल" required hint="10-digit mobile number" error={errors.mobile}>
            <Input name="mobile" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} />
          </Field>
          <Field label="Email Address" labelHi="ईमेल" required hint="The verification code is sent here" error={errors.email}>
            <Input name="email" type="email" autoComplete="email" maxLength={120} />
          </Field>
          <Field label="Full Address" labelHi="पूरा पता" required error={errors.address} className="sm:col-span-2">
            <Textarea name="address" rows={3} maxLength={300} autoComplete="street-address" />
          </Field>
          <Field label="District" labelHi="जिला" required error={errors.district}>
            <Input name="district" maxLength={60} autoComplete="address-level2" />
          </Field>
          <Field label="State" labelHi="राज्य" required error={errors.state}>
            <Select name="state" defaultValue={DEFAULT_STATE} options={INDIAN_STATES} autoComplete="address-level1" />
          </Field>
          <Field label="PIN Code" labelHi="पिन कोड" required error={errors.pincode}>
            <Input name="pincode" inputMode="numeric" autoComplete="postal-code" maxLength={6} pattern="[0-9]*" />
          </Field>
        </Group>

        <Group legend="Aadhaar" legendHi="आधार">
          <Field
            label="Aadhaar Number"
            labelHi="आधार संख्या"
            required
            error={errors.aadhaar}
            hint="12 digits. Stored encrypted; only the last 4 digits are ever shown (e.g. XXXX XXXX 1234)."
            className="sm:col-span-2"
          >
            <Input name="aadhaar" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="1234 5678 9012" />
          </Field>
          <Checkbox
            name="aadhaarConsent"
            value="true"
            required
            className="sm:col-span-2"
            error={errors.aadhaarConsent}
            label="I consent to Vishal Computers recording my Aadhaar number for institute records. It is stored securely with restricted staff access and shown only masked (last 4 digits) on my dashboard and printed forms."
          />
        </Group>

        <Group legend="Profile Photograph" legendHi="फोटो">
          <Field
            label="Profile Photograph"
            labelHi="फोटो"
            required
            error={errors[STUDENT_PHOTO_FIELD]}
            hint={`A clear, recent passport-style photo (JPG, PNG or WEBP, max ${MAX_PHOTO}). Required once: the same photo is used on your admission form, dashboard and certificate.`}
            className="sm:col-span-2"
          >
            <FileInput
              name={STUDENT_PHOTO_FIELD}
              onFileChange={(f) => {
                setPhoto(f);
                // A valid photo replaces any earlier "required" / server message.
                if (f)
                  setErrors((prev) => {
                    const next = { ...prev };
                    delete next[STUDENT_PHOTO_FIELD];
                    return next;
                  });
              }}
              buttonLabel="Choose photo"
            />
          </Field>
        </Group>

        <Group legend="Create Password" legendHi="पासवर्ड बनाएं">
          <Field label="Password" labelHi="पासवर्ड" required error={errors.password}>
            <PasswordInput
              name="password"
              autoComplete="new-password"
              maxLength={72}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Field label="Confirm Password" labelHi="पासवर्ड दोबारा" required error={errors.confirmPassword}>
            <PasswordInput name="confirmPassword" autoComplete="new-password" maxLength={72} />
          </Field>
          <div className="sm:col-span-2">
            <PasswordStrength password={password} />
          </div>
        </Group>

        <Honeypot />

        {formError ? <Alert tone="error">{formError}</Alert> : null}

        <div className="space-y-3">
          <Button type="submit" size="lg" loading={submitting} rightIcon={submitting ? undefined : <Icon name="arrowRight" size={18} />}>
            {submitting ? "Sending code…" : "Register & Send Code"}
          </Button>
          <SlowNotice show={slow} />
          <p id="register-note" className="text-sm text-ink-soft">
            Fields marked * are required. A 6-digit verification code is emailed to you, and your Student Registration
            ID is generated when you confirm it.
          </p>
          <p className="text-sm">
            Already registered?{" "}
            <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline">
              Login here
            </Link>
            <span className="mx-2 text-ink-soft">·</span>
            Have a code already?{" "}
            <Link href="/register/verify" className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline">
              Verify your email
            </Link>
          </p>
        </div>
      </form>
    </>
  );
}
