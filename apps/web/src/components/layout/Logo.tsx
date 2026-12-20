import Link from "next/link";
import { SITE } from "@vc/shared";
import { cn } from "@/lib/cn";

/** "VC" mark + wordmark. The link's accessible name is the institute name. */
export function Logo({ tone = "light", className }: { tone?: "light" | "dark"; className?: string }) {
  const dark = tone === "dark";
  return (
    <Link href="/" className={cn("flex min-h-11 items-center gap-3", className)}>
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-md bg-linear-to-br from-brand-600 to-navy-900 font-heading text-lg font-bold text-white shadow-card ring-2 ring-accent-400"
      >
        VC
      </span>
      <span className="flex flex-col leading-tight">
        <span className={cn("font-heading text-base font-bold tracking-wide whitespace-nowrap sm:text-lg", dark ? "text-white" : "text-navy-900")}>
          VISHAL COMPUTERS
        </span>
        <span className={cn("text-xs font-medium whitespace-nowrap sm:text-sm", dark ? "text-white/75" : "text-ink-soft")}>
          {SITE.address.town} · {SITE.address.district} · UP
        </span>
      </span>
    </Link>
  );
}
