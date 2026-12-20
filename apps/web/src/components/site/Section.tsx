import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Container } from "@/components/ui/Container";

/** Vertical rhythm wrapper for page sections. */
export function Section({
  children,
  tone = "canvas",
  className,
  labelledBy,
  id,
}: {
  children: ReactNode;
  tone?: "canvas" | "surface";
  className?: string;
  labelledBy?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cn("py-14 sm:py-18", tone === "surface" ? "bg-surface" : "bg-canvas", className)}
    >
      <Container>{children}</Container>
    </section>
  );
}
