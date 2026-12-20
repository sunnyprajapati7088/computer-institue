"use client";

import { ENQUIRY_SUBJECTS, SITE, enquirySchema, whatsappLink, type EnquirySubject } from "@vc/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPost, isApiRequestError } from "@/lib/api";
import { resolveSubject } from "@/lib/enquiry";
import { focusFirstInvalid, submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { Honeypot } from "./Honeypot";
import { SlowNotice } from "./SlowNotice";

export interface EnquiryFormProps {
  defaultSubject?: EnquirySubject | "";
  defaultMessage?: string;
  /**
   * Prefill subject / message from ?subject= (code or label) and ?service= after mount.
   * Done on the one mounted form (not by swapping in a new form after a Suspense boundary
   * resolves), so anything the visitor typed before the page finished loading is kept.
   */
  prefillFromUrl?: boolean;
}

/** Contact page enquiry form → POST /enquiries (validated with the shared enquirySchema first). */
export function EnquiryForm({ defaultSubject = "", defaultMessage = "", prefillFromUrl = false }: EnquiryFormProps) {
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const form = formRef.current;
    if (!prefillFromUrl || !form) return;
    const params = new URLSearchParams(window.location.search);
    const subject = resolveSubject(params.get("subject"));
    const service = params.get("service")?.slice(0, 120).trim();
    const subjectEl = form.elements.namedItem("subject");
    const messageEl = form.elements.namedItem("message");
    if (subject && subjectEl instanceof HTMLSelectElement && !subjectEl.value) subjectEl.value = subject;
    if (service && messageEl instanceof HTMLTextAreaElement && !messageEl.value.trim()) {
      messageEl.value = `I would like to apply for / know more about: ${service}.`;
    }
  }, [prefillFromUrl]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slow, setSlow] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    const raw = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const parsed = enquirySchema.safeParse(raw);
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
      await apiPost("/enquiries", parsed.data, { onSlow: setSlow });
      setSentTo(parsed.data.name);
      form.reset();
    } catch (err) {
      if (isApiRequestError(err) && err.fields) {
        setErrors(err.fields);
        focusFirstInvalid(form, err.fields);
      }
      setFormError(submitErrorMessage(err));
    } finally {
      setSubmitting(false);
      setSlow(false);
    }
  }

  if (sentTo) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title={`Thank you, ${sentTo}! Your message has been sent.`}>
          <p>We will call or WhatsApp you soon, usually within one working day ({SITE.hours}).</p>
          <p lang="hi">धन्यवाद! हम जल्द ही आपसे संपर्क करेंगे।</p>
        </Alert>
        <Button variant="outline" onClick={() => setSentTo(null)}>
          Send another message
        </Button>
      </div>
    );
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="grid gap-5 sm:grid-cols-2" aria-describedby="enquiry-note">
      <Field label="Full Name" labelHi="पूरा नाम" required error={errors.name}>
        <Input name="name" autoComplete="name" maxLength={80} />
      </Field>
      <Field label="Mobile" labelHi="मोबाइल" required hint="10-digit mobile number" error={errors.phone}>
        <Input name="phone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} />
      </Field>
      <Field label="Email" labelHi="ईमेल" required error={errors.email} className="sm:col-span-2">
        <Input name="email" type="email" autoComplete="email" maxLength={120} />
      </Field>
      <Field label="I am interested in" labelHi="सेवा चुनें" required error={errors.subject} className="sm:col-span-2">
        <Select name="subject" defaultValue={defaultSubject} placeholder="Select a service" options={ENQUIRY_SUBJECTS} />
      </Field>
      <Field label="Your Message" labelHi="आपका संदेश" required error={errors.message} className="sm:col-span-2">
        <Textarea name="message" rows={5} maxLength={1000} defaultValue={defaultMessage} />
      </Field>
      <Honeypot />

      {formError ? (
        <Alert tone="error" className="sm:col-span-2">
          {formError}
        </Alert>
      ) : null}

      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" loading={submitting} rightIcon={submitting ? undefined : <Icon name="arrowRight" size={18} />}>
          {submitting ? "Sending…" : "Send Message"}
        </Button>
        <Button
          href={whatsappLink("Hello Vishal Computers, I have an enquiry.")}
          variant="whatsapp"
          size="lg"
          leftIcon={<Icon name="whatsapp" size={18} />}
        >
          WhatsApp instead
        </Button>
      </div>
      <div className="sm:col-span-2">
        <SlowNotice show={slow} />
        <p id="enquiry-note" className="text-sm text-ink-soft">
          Fields marked * are required. We use your details only to reply to this enquiry.
        </p>
      </div>
    </form>
  );
}
