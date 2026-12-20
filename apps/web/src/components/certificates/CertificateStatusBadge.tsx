import type { CertificateStatus } from "@vc/shared";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { CERTIFICATE_STATUS_META } from "@/lib/certificate";
import { cn } from "@/lib/cn";

/** Certificate status pill: icon + English label (+ optional Hindi). Never colour alone. */
export function CertificateStatusBadge({ status, hindi, className }: { status: CertificateStatus; hindi?: boolean; className?: string }) {
  const meta = CERTIFICATE_STATUS_META[status] ?? CERTIFICATE_STATUS_META.PENDING;
  return (
    <Badge tone={meta.tone} className={cn("print-exact", className)} data-testid="certificate-status" data-status={status}>
      <Icon name={meta.icon} size={12} />
      {meta.label}
      {hindi ? (
        <span lang="hi" className="font-normal">
          ({meta.labelHi})
        </span>
      ) : null}
    </Badge>
  );
}
