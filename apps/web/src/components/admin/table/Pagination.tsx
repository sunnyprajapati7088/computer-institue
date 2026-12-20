import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

export interface PaginationProps {
  page: number;
  limit: number;
  total: number;
  /** Called with the page to show (1-based). */
  onPage: (page: number) => void;
  /** Disables the buttons while a page is loading. */
  busy?: boolean;
}

/** "Showing 21–40 of 95" text for a Paginated<T> response. */
export function rangeText(page: number, limit: number, total: number): string {
  if (total === 0) return "Nothing to show.";
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return `Showing ${from}–${to} of ${total}`;
}

export const pageCount = (limit: number, total: number) => Math.max(1, Math.ceil(total / Math.max(1, limit)));

/** Previous / Next with "Page x of y". Renders nothing when everything fits on one page. */
export function Pagination({ page, limit, total, onPage, busy }: PaginationProps) {
  const pages = pageCount(limit, total);
  if (total <= limit && page <= 1) return null;
  return (
    <nav aria-label="Pagination" data-testid="pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <Button variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)} leftIcon={<Icon name="chevronLeft" size={16} />}>
        Previous
      </Button>
      <p className="text-sm text-ink-soft" aria-current="page" data-testid="page-indicator">
        Page {page} of {pages}
      </p>
      <Button variant="outline" size="sm" disabled={page >= pages || busy} onClick={() => onPage(page + 1)} rightIcon={<Icon name="chevronRight" size={16} />}>
        Next
      </Button>
    </nav>
  );
}
