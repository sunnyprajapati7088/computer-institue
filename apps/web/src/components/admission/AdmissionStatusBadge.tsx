import type { AdmissionStatus } from "@vc/shared";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { ADMISSION_STATUS_META } from "@/lib/admission";
import { cn } from "@/lib/cn";

/** Status pill: icon + English label (+ optional Hindi). Never colour alone. */
export function AdmissionStatusBadge({ status, hindi, className }: { status: AdmissionStatus; hindi?: boolean; className?: string }) {
  const meta = ADMISSION_STATUS_META[status] ?? ADMISSION_STATUS_META.PENDING;
  return (
    <Badge tone={meta.tone} className={cn("print-exact", className)} data-testid="admission-status" data-status={status}>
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
