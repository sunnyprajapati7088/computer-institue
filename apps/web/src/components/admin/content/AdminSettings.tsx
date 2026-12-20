"use client";

import { bankDetailsSchema, contactSettingsSchema, type AdminSettingsDto, type BankDetailsDto, type ContactSettingsDto } from "@vc/shared";
import { useRef, useState, type FormEvent } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiDelete, apiPut } from "@/lib/api";
import { formatPhone } from "@/lib/phone";
import { ConfirmDialog, FormError, LoadState, PageHeading, SuccessNotice, formatDateTimeIST, useWriteForm, validate } from "./common";

const LIVE_NOTE = "Changes reach the public site within about a minute.";

function Updated({ at }: { at?: string }) {
  return at ? <p className="text-xs text-ink-soft">Last saved {formatDateTimeIST(at)} (India time)</p> : null;
}

/* ---------- bank ---------- */

const emptyBank = { accountName: "", bankName: "", accountNo: "", ifsc: "", branch: "", upiId: "" };

export function BankForm({
  bank,
  updatedAt,
  onSaved,
}: {
  bank?: BankDetailsDto;
  updatedAt?: string;
  onSaved: (s: AdminSettingsDto | null, message: string) => void;
}) {
  const [v, setV] = useState(() => (bank ? { ...emptyBank, ...bank, branch: bank.branch ?? "", upiId: bank.upiId ?? "" } : emptyBank));
  const [confirmRemove, setConfirmRemove] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, formError, busy, submit } = useWriteForm();
  const set = (k: keyof typeof v, value: string) => setV((s) => ({ ...s, [k]: value }));

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submit(
      formRef.current,
      () => validate(bankDetailsSchema, v),
      async (data) => onSaved(await apiPut<AdminSettingsDto>("/admin/settings/bank", data), "Bank details have been saved."),
    );
  }

  return (
    <Card>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-4" data-testid="bank-form" aria-labelledby="bank-title">
        <div className="space-y-1">
          <h2 id="bank-title" className="text-lg font-semibold">
            Bank details
          </h2>
          <p className="text-sm text-ink-soft">
            Shown to students on the printable admission form so they can pay the fee. {bank ? "" : "No bank details are saved yet, so the form shows none."}
          </p>
          <Updated at={updatedAt} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Account holder name" required error={errors.accountName}>
            <Input name="accountName" value={v.accountName} maxLength={120} autoComplete="off" onChange={(e) => set("accountName", e.target.value)} />
          </Field>
          <Field label="Bank name" required error={errors.bankName}>
            <Input name="bankName" value={v.bankName} maxLength={120} autoComplete="off" onChange={(e) => set("bankName", e.target.value)} />
          </Field>
          <Field label="Account number" required error={errors.accountNo} hint="6 to 18 digits">
            <Input name="accountNo" inputMode="numeric" value={v.accountNo} maxLength={18} autoComplete="off" onChange={(e) => set("accountNo", e.target.value)} />
          </Field>
          <Field label="IFSC code" required error={errors.ifsc} hint="11 characters, e.g. SBIN0001234">
            <Input
              name="ifsc"
              value={v.ifsc}
              maxLength={11}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => set("ifsc", e.target.value.toUpperCase())}
            />
          </Field>
          <Field label="Branch" hint="Optional" error={errors.branch}>
            <Input name="branch" value={v.branch} maxLength={120} autoComplete="off" onChange={(e) => set("branch", e.target.value)} />
          </Field>
          <Field label="UPI ID" hint="Optional, e.g. name@okaxis" error={errors.upiId}>
            <Input name="upiId" value={v.upiId} maxLength={80} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => set("upiId", e.target.value)} />
          </Field>
        </div>
        <FormError message={formError} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={busy} data-testid="bank-save">
            Save bank details
          </Button>
          {bank ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmRemove(true)} data-testid="bank-remove">
              Remove bank details
            </Button>
          ) : null}
        </div>
      </form>
      {confirmRemove ? (
        <ConfirmDialog
          title="Remove bank details?"
          confirmLabel="Remove bank details"
          confirmVariant="danger"
          testId="bank-remove-confirm"
          onClose={() => setConfirmRemove(false)}
          onConfirm={async () => {
            const r = await apiDelete<AdminSettingsDto | { ok: true } | undefined>("/admin/settings/bank");
            setConfirmRemove(false);
            setV(emptyBank);
            onSaved(r && "contact" in r ? r : null, "Bank details have been removed.");
          }}
        >
          <p className="text-sm">
            The admission form will no longer show bank details for paying the fee. You can add them again at any time.
          </p>
        </ConfirmDialog>
      ) : null}
    </Card>
  );
}

/* ---------- contact ---------- */

const MAX_PHONES = 3;

export function ContactForm({ contact, updatedAt, onSaved }: { contact: ContactSettingsDto; updatedAt?: string; onSaved: (s: AdminSettingsDto) => void }) {
  const [phones, setPhones] = useState<string[]>(() => (contact.phones.length > 0 ? [...contact.phones] : [""]));
  const [whatsapp, setWhatsapp] = useState(() => {
    const d = contact.whatsapp.replace(/\D/g, "");
    return d.length === 12 && d.startsWith("91") ? d.slice(2) : contact.whatsapp;
  });
  const [address, setAddress] = useState({ ...contact.address, pincode: contact.address.pincode ?? "" });
  const [hours, setHours] = useState({ ...contact.hours });
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, formError, busy, submit } = useWriteForm();
  const setAddr = (k: keyof typeof address, value: string) => setAddress((a) => ({ ...a, [k]: value }));

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = { phones: phones.map((p) => p.trim()).filter(Boolean), whatsapp, address, hours };
    void submit(
      formRef.current,
      () => validate(contactSettingsSchema, body),
      async (data) => onSaved(await apiPut<AdminSettingsDto>("/admin/settings/contact", data)),
    );
  }

  const err = (k: string) => errors[k];
  const phonesError = !phones.some((_, i) => errors[`phones.${i}`]) ? errors.phones : undefined;

  return (
    <Card>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-5" data-testid="contact-form" aria-labelledby="contact-title">
        <div className="space-y-1">
          <h2 id="contact-title" className="text-lg font-semibold">
            Contact details
          </h2>
          <p className="text-sm text-ink-soft">
            Shown in the top bar, the footer, the WhatsApp button and the contact page. {LIVE_NOTE}
          </p>
          <Updated at={updatedAt} />
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-navy-900">Phone numbers (1 to {MAX_PHONES})</legend>
          {phones.map((p, i) => (
            <div key={i} className="flex items-start gap-2">
              <Field label={`Phone ${i + 1}`} required={i === 0} error={err(`phones.${i}`)} className="min-w-0 flex-1" hint={i === 0 ? "10-digit mobile number" : undefined}>
                <Input
                  name={`phones.${i}`}
                  type="tel"
                  inputMode="tel"
                  value={p}
                  maxLength={16}
                  autoComplete="off"
                  onChange={(e) => setPhones((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                />
              </Field>
              {phones.length > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPhones((prev) => prev.filter((_, j) => j !== i))}
                  aria-label={`Remove phone ${i + 1}`}
                  className="mt-[1.625rem]"
                >
                  <Icon name="close" size={16} />
                </Button>
              ) : null}
            </div>
          ))}
          {phonesError ? <p className="text-sm font-medium text-danger-700">{phonesError}</p> : null}
          {phones.length < MAX_PHONES ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setPhones((prev) => [...prev, ""])} leftIcon={<Icon name="phone" size={16} />}>
              Add phone number
            </Button>
          ) : null}
        </fieldset>

        <Field label="WhatsApp number" required error={err("whatsapp")} hint="10-digit mobile number used for the WhatsApp button.">
          <Input name="whatsapp" type="tel" inputMode="tel" value={whatsapp} maxLength={16} autoComplete="off" onChange={(e) => setWhatsapp(e.target.value)} />
        </Field>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-navy-900">Address</legend>
          <Field label="Street / locality" required error={err("address.line1")}>
            <Input name="address.line1" value={address.line1} maxLength={200} onChange={(e) => setAddr("line1", e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Town" required error={err("address.town")}>
              <Input name="address.town" value={address.town} maxLength={60} onChange={(e) => setAddr("town", e.target.value)} />
            </Field>
            <Field label="District" required error={err("address.district")}>
              <Input name="address.district" value={address.district} maxLength={60} onChange={(e) => setAddr("district", e.target.value)} />
            </Field>
            <Field label="State" required error={err("address.state")}>
              <Input name="address.state" value={address.state} maxLength={60} onChange={(e) => setAddr("state", e.target.value)} />
            </Field>
            <Field label="PIN code" hint="Optional, 6 digits" error={err("address.pincode")}>
              <Input name="address.pincode" inputMode="numeric" value={address.pincode} maxLength={6} onChange={(e) => setAddr("pincode", e.target.value)} />
            </Field>
            <Field label="Country" required error={err("address.country")}>
              <Input name="address.country" value={address.country} maxLength={60} onChange={(e) => setAddr("country", e.target.value)} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-semibold text-navy-900">Opening hours</legend>
          <Field label="Short (top bar)" required error={err("hours.short")} hint="e.g. Mon–Sat 9:00 AM – 7:00 PM">
            <Input name="hours.short" value={hours.short} maxLength={80} onChange={(e) => setHours((h) => ({ ...h, short: e.target.value }))} />
          </Field>
          <Field label="Full (footer and contact page)" required error={err("hours.long")} hint="e.g. Monday to Saturday, 9:00 AM - 7:00 PM">
            <Input name="hours.long" value={hours.long} maxLength={160} onChange={(e) => setHours((h) => ({ ...h, long: e.target.value }))} />
          </Field>
        </fieldset>

        <FormError message={formError} />
        <Button type="submit" loading={busy} data-testid="contact-save">
          Save contact details
        </Button>
      </form>
    </Card>
  );
}

/** /admin/settings (ADMIN only): bank details for the admission form, and the public contact details. */
export function AdminSettings() {
  const { data, error, errorStatus, reload, setData } = usePortalQuery<AdminSettingsDto>("/admin/settings");
  const [notice, setNotice] = useState<string | null>(null);
  // Remount the forms with fresh values after a save.
  const [version, setVersion] = useState(0);

  const state = LoadState({ data, error, errorStatus, reload });
  if (state) {
    return errorStatus === 403 ? (
      state
    ) : (
      <div className="space-y-6">
        <PageHeading title="Settings" titleHi="सेटिंग्स" />
        {state}
      </div>
    );
  }
  const s = data!;

  return (
    <div className="space-y-6">
      <PageHeading title="Settings" titleHi="सेटिंग्स" intro={`Bank details for the admission form and the institute's contact details. ${LIVE_NOTE}`} />
      <SuccessNotice message={notice} />
      <Alert tone="info" live={false}>
        Currently shown on the site: {s.contact.phones.map(formatPhone).join(", ")} · WhatsApp {formatPhone(s.contact.whatsapp.replace(/^91(?=\d{10}$)/, ""))}
      </Alert>
      <div className="grid gap-6 xl:grid-cols-2">
        <BankForm
          key={`bank-${version}`}
          bank={s.bank}
          updatedAt={s.updatedAt?.bank}
          onSaved={(next, message) => {
            setData(next ?? { ...s, bank: undefined });
            setVersion((x) => x + 1);
            setNotice(message);
          }}
        />
        <ContactForm
          key={`contact-${version}`}
          contact={s.contact}
          updatedAt={s.updatedAt?.contact ?? s.updatedAt?.phones}
          onSaved={(next) => {
            setData(next);
            setVersion((x) => x + 1);
            setNotice(`Contact details have been saved. ${LIVE_NOTE}`);
          }}
        />
      </div>
    </div>
  );
}
