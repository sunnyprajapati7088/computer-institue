import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import type { StatusMeta } from "./format";

/** Status pill with icon + text (never colour alone). */
export function StatusPill({ meta, status, testId = "status" }: { meta: StatusMeta; status: string; testId?: string }) {
  return (
    <Badge tone={meta.tone} data-testid={testId} data-status={status}>
      <Icon name={meta.icon} size={12} />
      {meta.label}
    </Badge>
  );
}
