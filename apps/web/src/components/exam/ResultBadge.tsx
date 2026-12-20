import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";

/** Passed / Failed pill: icon + text, never colour alone. */
export function ResultBadge({ passed, className }: { passed: boolean; className?: string }) {
  return (
    <Badge tone={passed ? "success" : "danger"} className={cn("print-exact", className)} data-testid="result-badge" data-passed={passed}>
      <Icon name={passed ? "checkCircle" : "xCircle"} size={12} />
      {passed ? "Passed" : "Failed"}
      <span lang="hi" className="font-normal">
        ({passed ? "उत्तीर्ण" : "अनुत्तीर्ण"})
      </span>
    </Badge>
  );
}
