"use client";

import type { Paginated } from "@vc/shared";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "../table/EmptyState";
import { Pagination, rangeText } from "../table/Pagination";
import { QueryError } from "../table/QueryError";

/** Results area shared by the admin lists: live "Showing x–y of n", skeleton, error, empty state, table, pagination. */
export function ListSection<T>({
  title,
  data,
  error,
  errorStatus,
  loading,
  reload,
  onPage,
  emptyTitle,
  emptyHint,
  children,
}: {
  title: string;
  data: Paginated<T> | null;
  error: string | null;
  errorStatus: number | null;
  loading: boolean;
  reload: () => void;
  onPage: (page: number) => void;
  emptyTitle: string;
  emptyHint?: string;
  children: (items: T[]) => ReactNode;
}) {
  if (error) return <QueryError error={error} status={errorStatus} onRetry={reload} />;
  return (
    <section aria-label={title} aria-busy={loading || undefined}>
      <p className="mb-3 text-sm text-ink-soft" aria-live="polite" data-testid="list-summary">
        {data ? rangeText(data.page, data.limit, data.total) : "Loading…"}
      </p>
      {!data ? (
        <Card className="space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-10 w-full" />
          ))}
        </Card>
      ) : data.items.length === 0 ? (
        <EmptyState title={emptyTitle}>{emptyHint}</EmptyState>
      ) : (
        children(data.items)
      )}
      {data ? <Pagination page={data.page} limit={data.limit} total={data.total} onPage={onPage} busy={loading} /> : null}
    </section>
  );
}
