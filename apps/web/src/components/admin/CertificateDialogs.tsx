"use client";

import { revokeCertificateSchema, type CertificateDto } from "@vc/shared";
import { useState, type FormEvent } from "react";
import { isUnauthenticated, redirectToLogin } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Textarea } from "@/components/ui/form";
import { apiPost, isApiRequestError } from "@/lib/api";
import { submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";

export interface CertificateTarget {
  id: string;
  certNo: string;
  studentName: string;
  courseName: string;
}

interface Props {
  target: CertificateTarget;
  onClose: () => void;
  onDone: (updated: CertificateDto) => void;
  /** 409: someone else already changed it; reload the admission. */
  onConflict: () => void;
}

const description = (t: CertificateTarget) => (
  <>
    <span className="font-semibold text-ink">{t.studentName}</span> · {t.courseName} · <span className="tabular-nums">{t.certNo}</span>
  </>
);

/** Shared error handling for revoke / restore. Returns the message to show, or null (redirected to login). */
function errorText(err: unknown, onConflict: () => void): string | null {
  if (isUnauthenticated(err)) {
    redirectToLogin();
    return null;
  }
  if (isApiRequestError(err) && err.status === 409) {
    onConflict();
    return `${err.message} The details have been refreshed.`;
  }
  if (isApiRequestError(err) && err.status === 403) return "You don't have permission to change certificates.";
  if (isApiRequestError(err) && err.status === 404) return "This certificate no longer exists. Close this dialog to refresh.";
  return submitErrorMessage(err);
}

/**
 * "Revoke certificate?" with a required reason (revokeCertificateSchema, 3–300 characters; the student sees it)
 * → POST /admin/certificates/:id/revoke → CertificateDto. Verification then answers REVOKED.
 */
export function RevokeCertificateDialog({ target, onClose, onDone, onConflict }: Props) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const parsed = revokeCertificateSchema.safeParse({ reason: String(new FormData(form).get("reason") ?? "") });
    setFormError(null);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      form.querySelector<HTMLTextAreaElement>('[name="reason"]')?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const updated = await apiPost<CertificateDto>(`/admin/certificates/${encodeURIComponent(target.id)}/revoke`, parsed.data);
      onDone(updated);
    } catch (err) {
      setBusy(false);
      if (isApiRequestError(err) && err.status === 422 && err.fields) setErrors(err.fields);
      const msg = errorText(err, onConflict);
      if (msg) setFormError(msg);
    }
  }

  return (
    <Dialog title="Revoke certificate?" description={description(target)} onClose={onClose} busy={busy}>
      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <p className="text-sm text-ink">
          The certificate stops being valid at once: the verification page will say it was revoked, and the student can no longer
          view, download or email it. You can restore it later with the same Certificate ID.
        </p>
        <Field label="Reason" required error={errors.reason} hint="The student sees this reason. At least 3 characters.">
          <Textarea name="reason" rows={3} maxLength={300} />
        </Field>
        {formError ? <Alert tone="error">{formError}</Alert> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={busy} data-testid="confirm-revoke">
            Revoke certificate
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** "Restore certificate?" → POST /admin/certificates/:id/restore → CertificateDto (same Certificate ID, reason cleared). */
export function RestoreCertificateDialog({ target, onClose, onDone, onConflict }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function restore() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiPost<CertificateDto>(`/admin/certificates/${encodeURIComponent(target.id)}/restore`);
      onDone(updated);
    } catch (err) {
      setBusy(false);
      const msg = errorText(err, onConflict);
      if (msg) setError(msg);
    }
  }

  return (
    <Dialog title="Restore certificate?" description={description(target)} onClose={onClose} busy={busy}>
      <div className="space-y-4">
        <p className="text-sm text-ink">
          The certificate becomes valid again with the same Certificate ID, and the revoke reason is cleared. The student is notified.
        </p>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" variant="success" loading={busy} onClick={restore} data-testid="confirm-restore">
            Restore certificate
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Revoke or restore, by mode. */
export function CertificateDialog({ mode, ...props }: Props & { mode: "revoke" | "restore" }) {
  return mode === "revoke" ? <RevokeCertificateDialog {...props} /> : <RestoreCertificateDialog {...props} />;
}
