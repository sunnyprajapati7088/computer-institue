import type { ElementType, HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface ContainerProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  size?: "md" | "lg";
}

/** Centered page width with responsive gutters (16px mobile → 32px desktop). */
export function Container({ as: Tag = "div", size = "lg", className, ...rest }: ContainerProps) {
  return (
    <Tag
      className={cn("mx-auto w-full px-4 sm:px-6 lg:px-8", size === "lg" ? "max-w-7xl" : "max-w-4xl", className)}
      {...rest}
    />
  );
}
