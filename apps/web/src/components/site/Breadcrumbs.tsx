import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export interface Crumb {
  label: string;
  href?: string;
}

/** Breadcrumb trail (last item = current page). Styled for the navy PageHero. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm">
      <ol className="flex flex-wrap items-center gap-1 text-white/75">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="flex items-center gap-1">
              {c.href && !last ? (
                <Link href={c.href} className="inline-flex min-h-11 items-center hover:text-accent-300 sm:min-h-8">
                  {c.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className="font-semibold text-white">
                  {c.label}
                </span>
              )}
              {!last ? <Icon name="chevronRight" size={14} className="text-white/50" /> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
