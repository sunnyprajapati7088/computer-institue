"use client";

import type { OkResponse } from "@vc/shared";
import { useState } from "react";
import { isUnauthenticated, redirectToLogin } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { apiPost, isApiRequestError } from "@/lib/api";

/**
 * Confirm "Reset exam attempt" → POST /admin/attempts/:id/reset. The attempt and its answers are deleted and the
 * student sits the exam again. 409 = a certificate already exists for this result.
 */
export function ResetAttemptDialog({
  attemptId,
  studentName,
  courseName,
  onClose,
  onDone,
}: {
  attemptId: string;
  studentName: string;
  courseName: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reset() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiPost<OkResponse>(`/admin/attempts/${encodeURIComponent(attemptId)}/reset`);
      onDone();
    } catch (err) {
      setBusy(false);
      if (isUnauthenticated(err)) return redirectToLogin();
      if (isApiRequestError(err) && err.status === 409) {
        setError("A certificate has already been issued for this result, so the attempt cannot be reset. Revoke the certificate first.");
        return;
      }
      if (isApiRequestError(err) && err.status === 403) {
        setError("You don't have permission to reset exam attempts.");
        return;
      }
      if (isApiRequestError(err) && err.status === 404) {
        setError("This attempt no longer exists (perhaps it was already reset). Close this dialog to refresh.");
        return;
      }
      setError(isApiRequestError(err) ? err.message : "Could not reset the attempt. Please try again.");
    }
  }

  return (
    <Dialog
      title="Reset exam attempt?"
      description={
        <>
          <span className="font-semibold text-ink">{studentName}</span> · {courseName}
        </>
      }
      onClose={onClose}
      busy={busy}
    >
      <div className="space-y-4">
        <p className="text-sm text-ink">
          The student&apos;s attempt, answers and result will be deleted, and the student will sit the exam again with new
          questions. If the course was marked completed, the admission goes back to approved.
        </p>
        <p className="text-sm font-semibold text-danger-700">This cannot be undone.</p>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" variant="danger" loading={busy} onClick={reset} data-testid="confirm-reset">
            Reset attempt
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
