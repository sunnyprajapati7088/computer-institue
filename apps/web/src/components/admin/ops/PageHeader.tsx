import type { ReactNode } from "react";

/** h1 + optional Hindi line + optional actions on the right. */
export function PageHeader({ title, titleHi, children }: { title: string; titleHi?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {titleHi ? (
          <p lang="hi" className="text-ink-soft">
            {titleHi}
          </p>
        ) : null}
      </div>
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </div>
  );
}
