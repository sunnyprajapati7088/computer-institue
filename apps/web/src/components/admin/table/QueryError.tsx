import { PortalError } from "@/components/portal/PortalError";
import { Alert } from "@/components/ui/Alert";
import { AdminOnlyPanel } from "./AdminOnlyPanel";

export interface QueryErrorProps {
  error: string;
  /** HTTP status from usePortalQuery (401 already redirected to /login). */
  status: number | null;
  onRetry: () => void;
  /** Title for 404, e.g. "Student not found". */
  notFoundTitle?: string;
}

/** Standard error output for admin pages: 403 → AdminOnlyPanel, 404 → "not found", anything else → message + Try again. */
export function QueryError({ error, status, onRetry, notFoundTitle = "Not found" }: QueryErrorProps) {
  if (status === 403) return <AdminOnlyPanel />;
  if (status === 404)
    return (
      <Alert tone="error" title={notFoundTitle}>
        {error}
      </Alert>
    );
  return <PortalError message={error} onRetry={onRetry} />;
}
