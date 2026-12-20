import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";
import { Breadcrumbs, type Crumb } from "./Breadcrumbs";

export interface PageHeroProps {
  title: ReactNode;
  titleHi?: string;
  eyebrow?: string;
  intro?: ReactNode;
  breadcrumbs?: Crumb[];
  /** Buttons or extra content below the intro. */
  children?: ReactNode;
}

/** Navy page header used by every inner page (same look as the home Hero, compact). */
export function PageHero({ title, titleHi, eyebrow, intro, breadcrumbs, children }: PageHeroProps) {
  return (
    <section aria-labelledby="page-title" className="on-dark relative isolate overflow-hidden bg-navy-950 text-white">
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(50rem_24rem_at_90%_-20%,rgb(29_99_237/0.4),transparent_60%),radial-gradient(30rem_18rem_at_0%_120%,rgb(251_191_36/0.12),transparent_60%)]"
      />
      <Container className="py-10 sm:py-14 lg:py-16">
        {breadcrumbs ? <Breadcrumbs items={[{ label: "Home", href: "/" }, ...breadcrumbs]} /> : null}
        <div className="mt-3 max-w-3xl">
          {eyebrow ? <p className="text-sm font-semibold tracking-wide text-accent-300 uppercase">{eyebrow}</p> : null}
          <h1 id="page-title" className="mt-1 text-3xl font-bold text-white sm:text-4xl lg:text-5xl">
            {title}
          </h1>
          {titleHi ? (
            <p lang="hi" className="mt-3 font-heading text-lg font-semibold text-accent-300 sm:text-xl">
              {titleHi}
            </p>
          ) : null}
          {intro ? <div className="mt-4 text-base text-white/85 sm:text-lg">{intro}</div> : null}
          {children ? <div className="mt-6">{children}</div> : null}
        </div>
      </Container>
    </section>
  );
}
