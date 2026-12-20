"use client";

import {
  STAMP_ORDER_IMAGE_FIELD,
  UPLOAD_LIMITS,
  formatINR,
  stampOrderSchema,
  whatsappLink,
  type StampOrderCreatedDto,
  type StampTypeDto,
} from "@vc/shared";
import { useState, type FormEvent } from "react";
import { Honeypot } from "@/components/forms/Honeypot";
import { SlowNotice } from "@/components/forms/SlowNotice";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, FileInput, Input, Select, Textarea, formatBytes } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPost, isApiRequestError } from "@/lib/api";
import { focusFirstInvalid, submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";

export interface StampOrderFormProps {
  stampTypes: StampTypeDto[];
  /** Controlled stamp type (set by the "Order Now" buttons on the cards). */
  stampType: string;
  onStampTypeChange: (name: string) => void;
}

const MAX_MB = formatBytes(UPLOAD_LIMITS.maxBytes);

/** Stamp order → multipart POST /stamp-orders (fields + optional reference image). Shows the order number. */
export function StampOrderForm({ stampTypes, stampType, onStampTypeChange }: StampOrderFormProps) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slow, setSlow] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [size, setSize] = useState("");
  const [orderNo, setOrderNo] = useState<string | null>(null);

  const selected = stampTypes.find((t) => t.name === stampType);

  const changeType = (name: string) => {
    onStampTypeChange(name);
    const t = stampTypes.find((x) => x.name === name);
    if (t) setSize(t.size);
  };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    const raw = Object.fromEntries(new FormData(form));
    delete raw[STAMP_ORDER_IMAGE_FIELD];
    const parsed = stampOrderSchema.safeParse(raw);
    setFormError(null);
    if (!parsed.success) {
      const next = zodFieldErrors(parsed.error);
      setErrors(next);
      focusFirstInvalid(form, next);
      return;
    }
    setErrors({});

    const body = new FormData();
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined && v !== "") body.append(k, String(v));
    }
    if (image) body.append(STAMP_ORDER_IMAGE_FIELD, image);

    setSubmitting(true);
    try {
      const res = await apiPost<StampOrderCreatedDto>("/stamp-orders", body, { onSlow: setSlow });
      setOrderNo(res.orderNo);
      form.reset();
      setImage(null);
      setSize("");
      setFileKey((k) => k + 1);
    } catch (err) {
      let fields: FieldErrors | undefined = isApiRequestError(err) ? err.fields : undefined;
      if (isApiRequestError(err) && (err.code === "PAYLOAD_TOO_LARGE" || err.code === "UNSUPPORTED_MEDIA")) {
        fields = {
          ...fields,
          [STAMP_ORDER_IMAGE_FIELD]:
            err.code === "PAYLOAD_TOO_LARGE"
              ? `The image is too large. Maximum size is ${MAX_MB}.`
              : "Please upload a JPG, PNG or WEBP image.",
        };
      }
      if (fields) {
        setErrors(fields);
        focusFirstInvalid(form, fields);
      }
      setFormError(
        fields?.[STAMP_ORDER_IMAGE_FIELD] && !(isApiRequestError(err) && err.code === "VALIDATION_FAILED")
          ? "Please check the reference image."
          : submitErrorMessage(err),
      );
    } finally {
      setSubmitting(false);
      setSlow(false);
    }
  }

  if (orderNo) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Order received — thank you!">
          <p>
            Your order number is{" "}
            <strong className="font-heading text-lg text-navy-900" data-testid="order-no">
              {orderNo}
            </strong>
            . Please keep it for reference.
          </p>
          <p>We will confirm the design, price and delivery with you by WhatsApp or phone.</p>
          <p lang="hi">आपका ऑर्डर मिल गया है। हम जल्द ही आपसे संपर्क करेंगे।</p>
        </Alert>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            href={whatsappLink(`Hello, I placed stamp order ${orderNo} on your website.`)}
            variant="whatsapp"
            leftIcon={<Icon name="whatsapp" size={18} />}
          >
            Send order no. on WhatsApp
          </Button>
          <Button variant="outline" onClick={() => setOrderNo(null)}>
            Place another order
          </Button>
        </div>
      </div>
    );
  }

  const typeOptions = stampTypes.map((t) => ({ value: t.name, label: `${t.name} — ${t.size} — ${formatINR(t.price)}` }));

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-5 sm:grid-cols-2">
      <Field label="Customer Name" labelHi="ग्राहक का नाम" required error={errors.customerName}>
        <Input name="customerName" autoComplete="name" maxLength={80} />
      </Field>
      <Field label="Mobile Number" labelHi="मोबाइल" required hint="10-digit mobile number" error={errors.mobile}>
        <Input name="mobile" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} />
      </Field>
      <Field label="Email" labelHi="ईमेल" hint="Optional" error={errors.email}>
        <Input name="email" type="email" autoComplete="email" maxLength={120} />
      </Field>
      <Field label="Stamp Type" labelHi="स्टाम्प का प्रकार" required error={errors.stampType}>
        <Select
          name="stampType"
          value={stampType}
          onChange={(e) => changeType(e.target.value)}
          placeholder="Select stamp type"
          options={typeOptions}
        />
      </Field>
      <Field label="Size" labelHi="साइज़" hint={selected ? `Standard size: ${selected.size}` : "Optional, e.g. 38 x 14 mm"} error={errors.size}>
        <Input name="size" value={size} onChange={(e) => setSize(e.target.value)} maxLength={40} />
      </Field>
      <Field label="Quantity" labelHi="संख्या" required error={errors.quantity}>
        <Input name="quantity" type="number" inputMode="numeric" min={1} max={100} defaultValue={1} />
      </Field>
      <Field
        label="Required Text on Stamp"
        labelHi="स्टाम्प पर लिखा जाने वाला टेक्स्ट"
        required
        hint="Write exactly what should appear, line by line. Please check the spelling."
        error={errors.requiredText}
        className="sm:col-span-2"
      >
        <Textarea name="requiredText" rows={4} maxLength={400} />
      </Field>
      <Field label="Delivery Address" labelHi="पता" required error={errors.address} className="sm:col-span-2">
        <Textarea name="address" rows={3} maxLength={300} autoComplete="street-address" />
      </Field>
      <Field
        label="Reference Image"
        labelHi="नमूना फोटो"
        hint={`Optional: a photo of an old stamp or your design. JPG, PNG or WEBP up to ${MAX_MB}.`}
        error={errors[STAMP_ORDER_IMAGE_FIELD]}
        className="sm:col-span-2"
      >
        <FileInput key={fileKey} name={STAMP_ORDER_IMAGE_FIELD} buttonLabel="Choose image" onFileChange={setImage} />
      </Field>
      <Honeypot />

      {formError ? (
        <Alert tone="error" className="sm:col-span-2">
          {formError}
        </Alert>
      ) : null}

      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" variant="accent" loading={submitting}>
          {submitting ? "Submitting…" : "Submit Order"}
        </Button>
        <Button
          href={whatsappLink(`Hello, I want to order a stamp${stampType ? `: ${stampType}` : ""}.`)}
          variant="whatsapp"
          size="lg"
          leftIcon={<Icon name="whatsapp" size={18} />}
        >
          Order on WhatsApp
        </Button>
      </div>
      <div className="sm:col-span-2">
        <SlowNotice show={slow} />
        <p className="text-sm text-ink-soft">We confirm every order by WhatsApp or phone before making the stamp.</p>
      </div>
    </form>
  );
}
