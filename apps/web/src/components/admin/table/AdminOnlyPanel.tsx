import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";

/**
 * Shown to STAFF on an ADMIN-only page, and on any admin page whose API answered 403
 * (data-testid="admin-only-panel").
 */
export function AdminOnlyPanel() {
  return (
    <div className="space-y-4" data-testid="admin-only-panel">
      <h1 className="text-2xl font-bold sm:text-3xl">Only administrators can open this page</h1>
      <Alert tone="warning" live={false}>
        Your staff account cannot open this page. Ask the institute&apos;s administrator if you need something changed here.
      </Alert>
      <Button href="/admin" variant="outline">
        Back to the admin dashboard
      </Button>
    </div>
  );
}
