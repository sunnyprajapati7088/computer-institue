import { cn } from "@/lib/cn";

/** Placeholder block shown while content loads. Reserve the final size to avoid layout shift. */
export function Skeleton({ className, inline }: { className?: string; /** <span> for use inside text (p, h1). */ inline?: boolean }) {
  const Tag = inline ? "span" : "div";
  return <Tag aria-hidden="true" className={cn("animate-pulse rounded-md bg-muted", inline && "inline-block align-middle", className)} />;
}
