/**
 * Reusable admin list pieces (Phase 6). Props are kept small on purpose:
 *
 * - DataTable({ caption, columns, children, showCaption?, testId? }): table with <caption>, <th scope="col">, inside a
 *   focusable named scroll region (relative, overflow-x-auto) so the page never scrolls sideways. Use TD for cells.
 * - Pagination({ page, limit, total, onPage, busy? }) + rangeText(page, limit, total).
 * - SearchBox({ value, onSearch, label?, hint? }): role="search" form, input name "q".
 * - StatusFilter({ value, options, onChange, label?, name?, testId? }) + statusOptions(statuses, label).
 * - EmptyState({ title, children?, icon? }).
 * - CsvDownloadButton({ path, query?, filename, label? }): fetches the CSV and saves it; shows API errors.
 * - AdminOnlyPanel(): "Only administrators can open this page" (STAFF on ADMIN-only pages, or any 403).
 * - QueryError({ error, status, onRetry, notFoundTitle? }): 403 → AdminOnlyPanel, 404 → not found, else retry.
 * - useListParams(spec) / listApiPath(base, params, limit, keys): filters + q + page kept in the URL query.
 * - useRole() / useIsAdmin(): role from GET /auth/me.
 */
export { AdminOnlyPanel } from "./AdminOnlyPanel";
export { CsvDownloadButton, type CsvDownloadButtonProps } from "./CsvDownloadButton";
export { DataTable, TD, type DataTableColumn, type DataTableProps } from "./DataTable";
export { EmptyState, type EmptyStateProps } from "./EmptyState";
export { Pagination, pageCount, rangeText, type PaginationProps } from "./Pagination";
export { QueryError, type QueryErrorProps } from "./QueryError";
export { SearchBox, type SearchBoxProps } from "./SearchBox";
export { StatusFilter, statusOptions, type FilterOption, type StatusFilterProps } from "./StatusFilter";
export { listApiPath, useListParams, type ListParams, type ParamSpec } from "./useListParams";
export { useIsAdmin, useRole } from "./useRole";
