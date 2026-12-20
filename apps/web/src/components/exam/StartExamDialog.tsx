"use client";

import type { AttemptDto, ExamSummaryDto } from "@vc/shared";
import { useState } from "react";
import { isUnauthenticated, redirectToLogin } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Icon, type IconName } from "@/components/ui/Icon";
import { apiPost, isApiRequestError } from "@/lib/api";
import { formatPercent } from "@/lib/exam";

/**
 * "Start exam" confirmation with the rules → POST /me/exams/:examId/attempts (201 new / 200 the running attempt).
 * 409 = the exam is already finished (or no questions); 403 = admission not approved.
 */
export function StartExamDialog({
  exam,
  onClose,
  onStarted,
  onConflict,
}: {
  exam: ExamSummaryDto;
  onClose: () => void;
  onStarted: (attempt: AttemptDto) => void;
  onConflict: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rules: { icon: IconName; text: string }[] = [
    { icon: "clock", text: `You have ${exam.durationMin} minutes once you start.` },
    { icon: "fileText", text: `${exam.questionCount} multiple-choice ${exam.questionCount === 1 ? "question" : "questions"}, one correct answer each.` },
    { icon: "target", text: `Pass mark: ${formatPercent(exam.passPercent)}.` },
    { icon: "lock", text: "One attempt only. You cannot sit this exam again after submitting." },
    { icon: "alertTriangle", text: "The timer keeps running if you leave the page or close the browser." },
    { icon: "checkCircle", text: "Your answers are saved automatically. When time runs out, the exam is submitted for you." },
  ];

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const attempt = await apiPost<AttemptDto>(`/me/exams/${encodeURIComponent(exam.examId)}/attempts`);
      onStarted(attempt);
    } catch (err) {
      setBusy(false);
      if (isUnauthenticated(err)) return redirectToLogin();
      if (isApiRequestError(err) && err.status === 409) {
        setError("This exam can no longer be started (it is already finished or not ready). The list has been refreshed.");
        onConflict();
        return;
      }
      setError(isApiRequestError(err) ? err.message : "Could not start the exam. Please try again.");
    }
  }

  return (
    <Dialog
      title="Start the exam?"
      description={
        <>
          <span className="font-semibold text-ink">{exam.courseName}</span> · Admission No{" "}
          <span className="tabular-nums">{exam.admissionNo}</span>
        </>
      }
      onClose={onClose}
      busy={busy}
    >
      <div className="space-y-4">
        <h3 className="font-heading text-base font-semibold text-navy-900">Exam rules</h3>
        <ul className="space-y-2.5" data-testid="exam-rules">
          {rules.map((r) => (
            <li key={r.text} className="flex gap-2.5 text-sm text-ink">
              <Icon name={r.icon} size={18} className="mt-0.5 shrink-0 text-brand-700" />
              <span>{r.text}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-ink-soft">Make sure you have a stable internet connection and {exam.durationMin} free minutes.</p>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Not now
          </Button>
          <Button type="button" variant="accent" loading={busy} onClick={start} data-testid="confirm-start">
            Start exam now
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
