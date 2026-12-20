import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Adds a hover lift for cards that are fully clickable. */
  interactive?: boolean;
  padding?: "none" | "md" | "lg";
}

export function Card({ interactive, padding = "md", className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-surface shadow-card",
        padding === "md" && "p-5 sm:p-6",
        padding === "lg" && "p-6 sm:p-8",
        interactive &&
          "transition-[box-shadow,transform,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-raised",
        className,
      )}
      {...rest}
    />
  );
}
