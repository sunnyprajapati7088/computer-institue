import type { AdmissionStatus, AttemptSummaryDto } from "@vc/shared";
import { ResultBadge } from "@/components/exam/ResultBadge";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { ATTEMPT_STATUS_LABEL, formatDateTime, formatPercent } from "@/lib/exam";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2 border-b border-border py-2 last:border-0">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="min-w-0 font-medium break-words text-ink">{children}</dd>
    </div>
  );
}

/** Admin admission detail: the student's online exam attempt (AdmissionDetailDto.attempt) + "Reset exam attempt". */
export function AttemptPanel({
  attempt,
  admissionStatus,
  onReset,
}: {
  attempt?: AttemptSummaryDto;
  admissionStatus: AdmissionStatus;
  onReset: () => void;
}) {
  return (
    <Card className="print:hidden" data-testid="attempt-panel">
      <h2 className="text-lg font-bold">Online exam</h2>
      {!attempt ? (
        <p className="mt-2 text-sm text-ink-soft" data-testid="attempt-none">
          {admissionStatus === "APPROVED" || admissionStatus === "COMPLETED"
            ? "The student has not started the exam yet."
            : "The exam opens for the student once this admission is approved."}
        </p>
      ) : (
        <div className="mt-2 space-y-3">
          <dl>
            <Row label="Status">
              <Badge tone={attempt.status === "IN_PROGRESS" ? "warning" : "neutral"} data-testid="attempt-status" data-status={attempt.status}>
                {ATTEMPT_STATUS_LABEL[attempt.status]}
              </Badge>
            </Row>
            {attempt.score !== undefined ? (
              <Row label="Score">
                <span className="tabular-nums" data-testid="attempt-score">
                  {attempt.score} / {attempt.total}
                  {attempt.percent !== undefined ? ` (${formatPercent(attempt.percent)})` : ""}
                </span>
              </Row>
            ) : (
              <Row label="Questions">
                <span className="tabular-nums">{attempt.total}</span>
              </Row>
            )}
            {attempt.grade ? (
              <Row label="Grade">
                <span data-testid="attempt-grade">{attempt.grade}</span>
              </Row>
            ) : null}
            {attempt.passed !== undefined ? (
              <Row label="Result">
                <ResultBadge passed={attempt.passed} />
              </Row>
            ) : null}
            <Row label="Started">{formatDateTime(attempt.startedAt)}</Row>
            <Row label="Deadline">{formatDateTime(attempt.deadlineAt)}</Row>
            {attempt.submittedAt ? (
              <Row label={attempt.status === "EXPIRED" ? "Time ran out" : "Submitted"}>{formatDateTime(attempt.submittedAt)}</Row>
            ) : null}
          </dl>
          <Button variant="danger" size="sm" onClick={onReset} leftIcon={<Icon name="alertTriangle" size={16} />}>
            Reset exam attempt
          </Button>
        </div>
      )}
    </Card>
  );
}
