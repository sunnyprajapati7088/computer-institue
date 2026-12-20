import type { ReactNode } from "react";
import { SITE, fullAddress, telLink } from "@vc/shared";
import { Container } from "@/components/ui/Container";
import { formatPhone } from "@/lib/phone";
import { PageHero } from "./PageHero";

export interface LegalSection {
  title: string;
  body: ReactNode;
}

/** Shared layout for Privacy Policy and Terms: numbered sections + contact block. */
export function LegalPage({
  title,
  titleHi,
  intro,
  sections,
  updated = "2026",
}: {
  title: string;
  titleHi: string;
  intro: string;
  sections: LegalSection[];
  updated?: string;
}) {
  return (
    <>
      <PageHero title={title} titleHi={titleHi} breadcrumbs={[{ label: title }]} intro={intro} />
      <div className="bg-surface py-12 sm:py-16">
        <Container size="md">
          <p className="text-sm text-ink-soft">Last updated: {updated}</p>
          <div className="mt-6 space-y-8">
            {sections.map((s, i) => (
              <section key={s.title} aria-labelledby={`legal-${i}`}>
                <h2 id={`legal-${i}`} className="text-xl font-bold sm:text-2xl">
                  {i + 1}. {s.title}
                </h2>
                <div className="mt-3 space-y-3 text-ink-soft [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-2">{s.body}</div>
              </section>
            ))}
            <section aria-labelledby="legal-contact">
              <h2 id="legal-contact" className="text-xl font-bold sm:text-2xl">
                {sections.length + 1}. Contact
              </h2>
              <address className="mt-3 text-ink-soft not-italic">
                {SITE.name}
                <br />
                {fullAddress()}
                <br />
                Phone:{" "}
                <a className="font-semibold text-brand-700 underline" href={telLink(SITE.phones[0])}>
                  {formatPhone(SITE.phones[0])}
                </a>
              </address>
            </section>
          </div>
        </Container>
      </div>
    </>
  );
}
