"use client";

import { Button, type ButtonVariant } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

/** Opens the browser's print dialog (Print / Save as PDF). Never printed itself. */
export function PrintButton({ variant = "primary", className }: { variant?: ButtonVariant; className?: string }) {
  return (
    <Button
      variant={variant}
      className={className ? `print:hidden ${className}` : "print:hidden"}
      leftIcon={<Icon name="fileText" size={18} />}
      onClick={() => window.print()}
    >
      Print / Save as PDF
    </Button>
  );
}
