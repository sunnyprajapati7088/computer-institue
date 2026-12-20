import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./Icon";

export type AlertTone = "info" | "success" | "warning" | "error";

const styles: Record<AlertTone, { box: string; icon: IconName }> = {
  info: { box: "border-info-700/25 bg-info-50 text-info-700", icon: "info" },
  success: { box: "border-success-700/25 bg-success-50 text-success-700", icon: "checkCircle" },
  warning: { box: "border-warning-700/25 bg-warning-50 text-warning-700", icon: "alertTriangle" },
  error: { box: "border-danger-700/25 bg-danger-50 text-danger-700", icon: "xCircle" },
};

export interface AlertProps {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** Errors interrupt screen readers (role="alert"); others are announced politely. */
  live?: boolean;
}

export function Alert({ tone = "info", title, children, className, live = true }: AlertProps) {
  const s = styles[tone];
  const role = live ? (tone === "error" ? "alert" : "status") : undefined;
  return (
    <div role={role} className={cn("flex gap-3 rounded-md border p-4 text-sm", s.box, className)}>
      <Icon name={s.icon} size={20} className="mt-0.5 shrink-0" />
      <div className="min-w-0 space-y-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="text-ink">{children}</div> : null}
      </div>
    </div>
  );
}
