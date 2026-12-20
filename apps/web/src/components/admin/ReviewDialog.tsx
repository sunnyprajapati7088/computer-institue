"use client";

import { rejectAdmissionSchema, reviewAdmissionSchema, type AdmissionDto } from "@vc/shared";
import { useState, type FormEvent } from "react";
import { isUnauthenticated, redirectToLogin } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Textarea } from "@/components/ui/form";
import { apiPost, isApiRequestError } from "@/lib/api";
import { submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";

export type ReviewMode = "approve" | "reject";

export interface ReviewTarget {
  id: string;
  admissionNo: string;
  studentName: string;
  courseName: string;
}

/**
 * Confirm dialog for an admission decision. Approve: optional remarks. Reject: a reason is required
 * (rejectAdmissionSchema, min 3 characters); the student sees it.
 * → POST /admin/admissions/:id/approve | reject. 409 = someone already decided it.
 */
export function ReviewDialog({
  mode,
  target,
  onClose,
  onDone,
  onConflict,
}: {
  mode: ReviewMode;
  target: ReviewTarget;
  onClose: () => void;
  onDone: (updated: AdmissionDto) => void;
  /** The admission was already decided elsewhere: reload the data. */
  onConflict?: () => void;
}) {
  const approve = mode === "approve";
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const remarks = String(new FormData(form).get("remarks") ?? "");
    const parsed = approve
      ? reviewAdmissionSchema.safeParse(remarks.trim() ? { remarks } : {})
      : rejectAdmissionSchema.safeParse({ remarks });
    setFormError(null);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      form.querySelector<HTMLTextAreaElement>('[name="remarks"]')?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const updated = await apiPost<AdmissionDto>(`/admin/admissions/${encodeURIComponent(target.id)}/${mode}`, parsed.data);
      onDone(updated);
    } catch (err) {
      setBusy(false);
      if (isUnauthenticated(err)) return redirectToLogin();
      if (isApiRequestError(err) && err.status === 409) {
        setFormError("This admission has already been decided (perhaps by another staff member). The list has been refreshed.");
        onConflict?.();
        return;
      }
      if (isApiRequestError(err) && err.status === 403) {
        setFormError("You don't have permission to decide admissions.");
        return;
      }
      if (isApiRequestError(err) && err.fields) {
        setErrors(err.fields);
        form.querySelector<HTMLTextAreaElement>('[name="remarks"]')?.focus();
      }
      setFormError(submitErrorMessage(err));
    }
  }

  return (
    <Dialog
      title={approve ? "Approve admission?" : "Reject admission?"}
      description={
        <>
          <span className="font-semibold text-ink">{target.studentName}</span> · {target.courseName} ·{" "}
          <span className="tabular-nums">{target.admissionNo}</span>
        </>
      }
      onClose={onClose}
      busy={busy}
    >
      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <Field
          label={approve ? "Remarks (optional)" : "Reason for rejection"}
          required={!approve}
          error={errors.remarks}
          hint={approve ? "Shown to the student, e.g. a batch time." : "The student sees this reason. At least 3 characters."}
        >
          <Textarea name="remarks" rows={3} maxLength={500} />
        </Field>
        {formError ? <Alert tone="error">{formError}</Alert> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={busy}
            variant={approve ? "success" : "danger"}
          >
            {approve ? "Approve admission" : "Reject admission"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
