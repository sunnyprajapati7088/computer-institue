import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface DataTableColumn {
  /** Column heading (rendered as <th scope="col">). */
  label: ReactNode;
  /** Visually hidden heading (e.g. an "Actions" column); still read by screen readers. */
  srOnly?: boolean;
  className?: string;
}

export interface DataTableProps {
  /** Table caption; also names the scrollable region ("Students", "Exam results"…). */
  caption: string;
  /** Show the caption visibly above the table (default: screen readers only). */
  showCaption?: boolean;
  columns: readonly (DataTableColumn | string)[];
  /** The <tr> rows. Put <th scope="row"> on the cell that names the row. */
  children: ReactNode;
  className?: string;
  /** Default "data-table". */
  testId?: string;
}

/**
 * Accessible admin table. Wide tables scroll inside their own focusable, named region (keyboard users can scroll
 * with the arrow keys), so the page itself never scrolls sideways at 375 px.
 *
 *   <DataTable caption="Students" columns={["Reg No", "Name", { label: "Actions", srOnly: true }]}>
 *     {rows.map((r) => <tr key={r.id}><th scope="row" className={TD}>{r.regNo}</th><td className={TD}>…</td></tr>)}
 *   </DataTable>
 */
export function DataTable({ caption, showCaption, columns, children, className, testId = "data-table" }: DataTableProps) {
  return (
    <div
      role="region"
      aria-label={caption}
      tabIndex={0}
      className={cn(
        "relative max-w-full overflow-x-auto rounded-lg border border-border bg-surface shadow-card focus-visible:shadow-focus focus-visible:outline-none",
        className,
      )}
    >
      <table className="w-full min-w-[40rem] text-left text-sm" data-testid={testId}>
        <caption className={showCaption ? "px-3 py-2 text-left font-heading font-semibold text-navy-900" : "sr-only"}>{caption}</caption>
        <thead className="bg-muted text-navy-900">
          <tr>
            {columns.map((c, i) => {
              const col = typeof c === "string" ? { label: c } : c;
              return (
                <th key={i} scope="col" className={cn("px-3 py-2.5 font-semibold whitespace-nowrap", col.className)}>
                  {col.srOnly ? <span className="sr-only">{col.label}</span> : col.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

/** Class for body cells (<td> and row-header <th>) so every admin table looks the same. */
export const TD = "px-3 py-3 align-top";
