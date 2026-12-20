"use client";

import type { NotificationDto, NotificationListDto } from "@vc/shared";
import { useEffect, useRef, useState } from "react";
import { PortalError } from "@/components/portal/PortalError";
import { isUnauthenticated, redirectToLogin, usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiPost, isApiRequestError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { unreadStore } from "@/lib/notifications";
import { Pagination } from "@/components/admin/table/Pagination";
import { formatDateTime } from "@/components/admin/ops/format";

export const MY_NOTIFICATIONS_PAGE_SIZE = 20;

/**
 * /dashboard/notifications: newest first. Unread ones show a "New" label and a stronger style. Opening the page
 * marks the unread ones on screen as read (POST /me/notifications/read { ids }); they keep the "New" label until
 * the student leaves. "Mark all as read" marks every notification (also on other pages) as read.
 */
export function MyNotifications() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload, setData } = usePortalQuery<NotificationListDto>(`/me/notifications?page=${page}&limit=${MY_NOTIFICATIONS_PAGE_SIZE}`);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const markedRef = useRef(new Set<string>());

  // Keep the menu badge in step with the list.
  useEffect(() => {
    if (data) unreadStore.set(data.unread);
  }, [data]);

  // Mark the unread notifications on screen as read (once each). The list keeps showing them as new for this visit.
  useEffect(() => {
    if (!data) return;
    const ids = data.items.filter((n) => !n.readAt && !markedRef.current.has(n.id)).map((n) => n.id);
    if (ids.length === 0) return;
    ids.forEach((id) => markedRef.current.add(id));
    apiPost("/me/notifications/read", { ids })
      .then(() => unreadStore.set((unreadStore.get() ?? ids.length) - ids.length))
      .catch((err: unknown) => {
        if (isUnauthenticated(err)) redirectToLogin();
        ids.forEach((id) => markedRef.current.delete(id));
      });
  }, [data]);

  async function markAll() {
    if (busy || !data) return;
    setBusy(true);
    setActionError(null);
    try {
      await apiPost("/me/notifications/read", { all: true });
      const now = new Date().toISOString();
      setData({ ...data, unread: 0, items: data.items.map((n) => (n.readAt ? n : { ...n, readAt: now })) });
      unreadStore.set(0);
      setNotice("All notifications are marked as read.");
    } catch (err) {
      if (isUnauthenticated(err)) return redirectToLogin();
      setActionError(isApiRequestError(err) ? err.message : "Could not update your notifications. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <PortalError message={error} onRetry={reload} />;

  const anyUnread = Boolean(data && (data.unread > 0 || data.items.some((n) => !n.readAt)));

  return (
    <div className="space-y-6" aria-busy={loading || undefined}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Notifications</h1>
          <p lang="hi" className="text-ink-soft">
            सूचनाएँ
          </p>
        </div>
        {anyUnread ? (
          <Button variant="outline" onClick={markAll} loading={busy} leftIcon={<Icon name="checkCircle" size={16} />} data-testid="mark-all-read">
            {busy ? "Marking…" : "Mark all as read"}
          </Button>
        ) : null}
      </div>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {actionError ? <Alert tone="error">{actionError}</Alert> : null}

      {!data ? (
        <Card className="space-y-3">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-16 w-full" />
          ))}
        </Card>
      ) : data.items.length === 0 ? (
        <Card padding="lg" className="text-center" data-testid="notifications-empty">
          <Icon name="info" size={36} className="mx-auto text-brand-700" />
          <p className="mt-2 font-heading font-semibold text-navy-900">No notifications yet</p>
          <p className="text-sm text-ink-soft">Messages from the institute will appear here.</p>
        </Card>
      ) : (
        <ul className="space-y-3" aria-label="Your notifications">
          {data.items.map((n: NotificationDto) => {
            const read = Boolean(n.readAt);
            return (
              <li
                key={n.id}
                data-testid="notification-item"
                data-read={read}
                className={cn("rounded-lg border p-4 shadow-card sm:p-5", read ? "border-border bg-surface" : "border-brand-200 bg-brand-50 border-l-4 border-l-brand-600")}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className={cn("min-w-0 text-base", read ? "font-semibold" : "font-bold")}>{n.title}</h2>
                  {!read ? (
                    <Badge tone="brand" data-testid="notification-new">
                      <Icon name="info" size={12} />
                      New
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-1 break-words whitespace-pre-wrap text-ink">{n.body}</p>
                <p className="mt-2 text-sm text-ink-soft">{formatDateTime(n.createdAt)}</p>
              </li>
            );
          })}
        </ul>
      )}
      {data ? <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} busy={loading} /> : null}
    </div>
  );
}
