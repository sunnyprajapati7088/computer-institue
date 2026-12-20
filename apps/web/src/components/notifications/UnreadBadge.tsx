"use client";

import { Badge } from "@/components/ui/Badge";
import { useUnreadCount } from "@/lib/notifications";

/** "3 new" pill (text, not only colour). Nothing when the count is 0 or unknown. */
export function UnreadBadge({ testId = "unread-badge", className }: { testId?: string; className?: string }) {
  const n = useUnreadCount();
  if (!n) return null;
  return (
    <Badge tone="danger" className={className} data-testid={testId} data-count={n}>
      {n > 99 ? "99+" : n}
      <span className="sr-only"> unread</span>
      <span aria-hidden="true"> new</span>
    </Badge>
  );
}
