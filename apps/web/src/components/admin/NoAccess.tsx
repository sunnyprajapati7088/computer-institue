import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";

/** Shown to a signed-in user without a staff role (or when the API answers 403). */
export function NoAccess() {
  return (
    <div className="space-y-4" data-testid="no-access">
      <h1 className="text-2xl font-bold sm:text-3xl">You don&apos;t have access to this page</h1>
      <Alert tone="warning" live={false}>
        This area is only for institute staff. If you are a student, your admissions, exams and certificates are in your
        dashboard.
      </Alert>
      <Button href="/dashboard" variant="outline">
        Go to my dashboard
      </Button>
    </div>
  );
}
