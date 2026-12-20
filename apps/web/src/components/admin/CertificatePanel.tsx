import type { CertificateDto } from "@vc/shared";
import { CertificateStatusBadge } from "@/components/certificates/CertificateStatusBadge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { formatDate } from "@/lib/admission";
import { formatDateTime, formatPercent } from "@/lib/exam";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2 border-b border-border py-2 last:border-0">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="min-w-0 font-medium break-words text-ink">{children}</dd>
    </div>
  );
}

/** Admin admission detail: the certificate earned with the attempt (AdmissionDetailDto.certificate) + Revoke / Restore. */
export function CertificatePanel({
  certificate: c,
  onRevoke,
  onRestore,
}: {
  certificate: CertificateDto;
  onRevoke: () => void;
  onRestore: () => void;
}) {
  return (
    <Card className="print:hidden" data-testid="certificate-panel" data-status={c.status}>
      <h2 className="text-lg font-bold">Certificate</h2>
      <div className="mt-2 space-y-3">
        <dl>
          <Row label="Certificate ID">
            <span className="font-heading tracking-wide tabular-nums" data-testid="admin-certificate-no">
              {c.certNo}
            </span>
          </Row>
          <Row label="Status">
            <CertificateStatusBadge status={c.status} />
          </Row>
          <Row label="Marks">
            <span className="tabular-nums">
              {c.marks} ({formatPercent(c.percent)}) · Grade {c.grade}
            </span>
          </Row>
          <Row label="Result">{formatDateTime(c.resultAt)}</Row>
          <Row label={c.status === "PENDING" ? "Available on" : "Available from"}>{formatDate(c.availableAt)}</Row>
          {c.status === "REVOKED" ? (
            <>
              {c.revokedAt ? <Row label="Revoked">{formatDateTime(c.revokedAt)}</Row> : null}
              <Row label="Reason">
                <span className="whitespace-pre-line" data-testid="admin-certificate-reason">
                  {c.revokeReason || "—"}
                </span>
              </Row>
            </>
          ) : null}
        </dl>
        {c.status === "REVOKED" ? (
          <>
            <p className="text-sm text-ink-soft">The verification page answers “revoked” for this ID. Restoring keeps the same Certificate ID.</p>
            <Button variant="success" size="sm" onClick={onRestore} leftIcon={<Icon name="checkCircle" size={16} />} data-testid="restore-certificate">
              Restore certificate
            </Button>
          </>
        ) : (
          <Button variant="danger" size="sm" onClick={onRevoke} leftIcon={<Icon name="xCircle" size={16} />} data-testid="revoke-certificate">
            Revoke certificate
          </Button>
        )}
      </div>
    </Card>
  );
}
