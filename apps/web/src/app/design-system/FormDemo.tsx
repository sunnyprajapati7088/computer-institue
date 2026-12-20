"use client";

import { ENQUIRY_SUBJECTS, UPLOAD_LIMITS, enquirySchema } from "@vc/shared";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, FileInput, Input, OtpInput, PasswordInput, Select, Textarea } from "@/components/ui/form";

type Errors = Partial<Record<string, string>>;

/** Interactive form-kit demo, validated with the shared enquirySchema (same rules as the API). */
export function FormDemo() {
  const [errors, setErrors] = useState<Errors>({});
  const [ok, setOk] = useState(false);
  const [otp, setOtp] = useState("");
  const [consent, setConsent] = useState(false);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const parsed = enquirySchema.safeParse(data);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        next[key] ??= issue.message;
      }
      setErrors(next);
      setOk(false);
      // Focus the first invalid field (state has not re-rendered yet, so look it up by name).
      const firstKey = parsed.error.issues[0] ? String(parsed.error.issues[0].path[0]) : "";
      const first = e.currentTarget.elements.namedItem(firstKey);
      if (first instanceof HTMLElement) first.focus();
      return;
    }
    setErrors({});
    setOk(true);
  }

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-5 md:grid-cols-2">
      <Field label="Full name" labelHi="पूरा नाम" required error={errors.name}>
        <Input name="name" autoComplete="name" />
      </Field>
      <Field label="Mobile number" required hint="10 digits, e.g. 98765 43210" error={errors.phone}>
        <Input name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" />
      </Field>
      <Field label="Email" required error={errors.email}>
        <Input name="email" type="email" autoComplete="email" />
      </Field>
      <Field label="Subject" required error={errors.subject}>
        <Select name="subject" defaultValue="" placeholder="Select a service" options={ENQUIRY_SUBJECTS} />
      </Field>
      <Field label="Message" required error={errors.message} className="md:col-span-2">
        <Textarea name="message" />
      </Field>
      <Field label="Password" hint="At least 8 characters with a letter and a number">
        <PasswordInput name="demoPassword" autoComplete="new-password" />
      </Field>
      <Field label="Email verification code" hint="We sent a 6-digit code to your email">
        <OtpInput value={otp} onChange={setOtp} />
      </Field>
      <Field
        label="Photo"
        hint={`JPG, PNG or WEBP up to ${UPLOAD_LIMITS.maxBytes / (1024 * 1024)} MB`}
        className="md:col-span-2"
      >
        <FileInput name="demoPhoto" buttonLabel="Choose photo" />
      </Field>
      <Checkbox
        className="md:col-span-2"
        checked={consent}
        onChange={(e) => setConsent(e.target.checked)}
        label="I agree to share my Aadhaar number for identity verification."
        hint="Only the last 4 digits are ever shown."
      />
      {/* Honeypot: hidden from people and assistive tech; bots fill it. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <Button type="submit">Validate with enquirySchema</Button>
        <Button type="button" variant="outline" loading>
          Saving…
        </Button>
      </div>
      {ok ? (
        <Alert tone="success" title="Looks good!" className="md:col-span-2">
          The values pass the shared enquiry schema.
        </Alert>
      ) : null}
    </form>
  );
}
