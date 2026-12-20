import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";

export function PortalError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="space-y-3">
      <Alert tone="error" title="Could not load this page">
        {message}
      </Alert>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
