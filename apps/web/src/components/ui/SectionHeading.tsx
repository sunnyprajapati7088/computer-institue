import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface SectionHeadingProps {
  /** Short English eyebrow, e.g. "Our Services". */
  eyebrow?: string;
  /** Hindi eyebrow shown after a middle dot, e.g. "हमारी सेवाएँ". */
  eyebrowHi?: string;
  title: ReactNode;
  intro?: ReactNode;
  align?: "left" | "center";
  as?: "h1" | "h2" | "h3";
  tone?: "light" | "dark";
  id?: string;
  className?: string;
}

export function SectionHeading({
  eyebrow,
  eyebrowHi,
  title,
  intro,
  align = "center",
  as: Heading = "h2",
  tone = "light",
  id,
  className,
}: SectionHeadingProps) {
  const dark = tone === "dark";
  return (
    <div className={cn("max-w-3xl", align === "center" ? "mx-auto text-center" : "text-left", className)}>
      {eyebrow || eyebrowHi ? (
        <p
          className={cn(
            "mb-2 text-sm font-semibold tracking-wide uppercase",
            dark ? "text-accent-300" : "text-accent-700",
          )}
        >
          {eyebrow}
          {eyebrow && eyebrowHi ? <span aria-hidden="true"> · </span> : null}
          {eyebrowHi ? (
            <span lang="hi" className="normal-case">
              {eyebrowHi}
            </span>
          ) : null}
        </p>
      ) : null}
      <Heading
        id={id}
        className={cn("text-2xl font-bold sm:text-3xl lg:text-4xl", dark && "text-white")}
      >
        {title}
      </Heading>
      {intro ? (
        <div className={cn("mt-3 text-base sm:text-lg", dark ? "text-white/80" : "text-ink-soft")}>{intro}</div>
      ) : null}
    </div>
  );
}
