import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Icon, type IconName } from "@/components/ui/Icon";

export interface EmptyStateProps {
  title: string;
  children?: ReactNode;
  icon?: IconName;
}

/** "Nothing here" card for an empty list (data-testid="empty-state"). */
export function EmptyState({ title, children, icon = "search" }: EmptyStateProps) {
  return (
    <Card padding="lg" className="text-center" data-testid="empty-state">
      <Icon name={icon} size={36} className="mx-auto text-brand-700" />
      <p className="mt-2 font-heading font-semibold text-navy-900">{title}</p>
      {children ? <div className="mt-1 text-sm text-ink-soft">{children}</div> : null}
    </Card>
  );
}
