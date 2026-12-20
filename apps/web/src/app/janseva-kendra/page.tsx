import type { Metadata } from "next";
import { JANSEVA_DISCLAIMER, JANSEVA_HIGHLIGHTS, SITE, telLink, whatsappLink } from "@vc/shared";
import { CtaBand } from "@/components/site/CtaBand";
import { FeatureCard } from "@/components/site/FeatureCard";
import { PageHero } from "@/components/site/PageHero";
import { Section } from "@/components/site/Section";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { JANSEVA_FEATURE_ICONS } from "@/lib/content";
import { contactHref } from "@/lib/enquiry";
import { formatPhone } from "@/lib/phone";
import { pageMetadata } from "@/lib/seo";
import { getJansevaServices, groupJanseva } from "@/lib/server-data";

export const metadata: Metadata = pageMetadata({
  title: "Janseva Kendra — Aadhaar, PAN, Certificates & Schemes",
  description:
    "Janseva Kendra in Seohara: Aadhaar updates, PAN card, income, caste and residence certificates, Ayushman, E-Shram, ration card, passport, PF and online forms. Private service centre.",
  path: "/janseva-kendra",
});

const GROUP_ICON: Record<string, IconName> = {
  aadhaar: "user",
  pan: "fileText",
  certificates: "award",
  schemes: "landmark",
  other: "clipboard",
};

export default async function JansevaKendraPage() {
  const groups = groupJanseva(await getJansevaServices());
  const disclaimer = JANSEVA_DISCLAIMER.split("not an official government website");

  return (
    <>
      <PageHero
        title="JANSEVA KENDRA — Digital & Government Services"
        titleHi="जनसेवा केंद्र — डिजिटल एवं सरकारी सेवाएँ"
        breadcrumbs={[{ label: "Janseva Kendra" }]}
        intro="Aadhaar, PAN, certificates, government schemes and everyday online form work — handled carefully at our Seohara centre."
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button href={contactHref("JANSEVA")} variant="accent" size="lg">
            Apply / Contact
          </Button>
          <Button href={telLink(SITE.phones[0])} variant="ghost-on-dark" size="lg" leftIcon={<Icon name="phone" size={18} />}>
            Call {formatPhone(SITE.phones[0])}
          </Button>
        </div>
      </PageHero>

      <Section tone="surface">
        <ul className="grid gap-5 md:grid-cols-3">
          {JANSEVA_HIGHLIGHTS.map((h, i) => (
            <li key={h.title}>
              <FeatureCard icon={JANSEVA_FEATURE_ICONS[i] ?? "checkCircle"} title={h.title}>
                {h.text}
              </FeatureCard>
            </li>
          ))}
        </ul>
        <Alert tone="warning" live={false} title="Please note" className="mt-8">
          {disclaimer.length === 2 ? (
            <>
              {disclaimer[0]}
              <strong>not an official government website</strong>
              {disclaimer[1]}
            </>
          ) : (
            JANSEVA_DISCLAIMER
          )}
        </Alert>
      </Section>

      <Section labelledBy="janseva-services-title">
        <SectionHeading
          id="janseva-services-title"
          eyebrow="Our Services"
          eyebrowHi="हमारी सेवाएँ"
          title="Choose a Service"
          intro="Tap Apply to send us an enquiry, or message us on WhatsApp with the service name."
        />
        <nav aria-label="Service groups" className="mt-8">
          <ul className="flex flex-wrap justify-center gap-2">
            {groups.map((g) => (
              <li key={g.key}>
                <a
                  href={`#group-${g.key}`}
                  className="inline-flex min-h-11 items-center rounded-full border border-border-strong bg-surface px-4 font-heading text-sm font-semibold text-navy-900 hover:border-brand-600 hover:text-brand-700"
                >
                  {g.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-10 space-y-12">
          {groups.map((g) => (
            <section key={g.key} id={`group-${g.key}`} aria-labelledby={`group-${g.key}-title`} className="scroll-mt-24">
              <div className="flex items-center gap-3">
                <span className="inline-flex size-11 items-center justify-center rounded-md bg-navy-950 text-accent-400">
                  <Icon name={GROUP_ICON[g.key] ?? "clipboard"} size={22} />
                </span>
                <div>
                  <h3 id={`group-${g.key}-title`} className="text-xl font-bold sm:text-2xl">
                    {g.name}
                  </h3>
                  <p lang="hi" className="text-sm font-semibold text-accent-700">
                    {g.nameHi}
                  </p>
                </div>
              </div>
              <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {g.services.map((s) => (
                  <li key={s.slug} className="flex h-full flex-col rounded-lg border border-border bg-surface p-5 shadow-card">
                    <h4 className="font-heading text-base font-semibold text-navy-900">{s.name}</h4>
                    <p className="mt-1 flex-1 text-sm text-ink-soft">{s.description}</p>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <Button href={contactHref("JANSEVA", s.name)} size="sm" aria-label={`Apply for ${s.name}`}>
                        Apply
                      </Button>
                      <Button
                        href={whatsappLink(`Hello, I need help with: ${s.name} (Janseva Kendra).`)}
                        variant="whatsapp"
                        size="sm"
                        leftIcon={<Icon name="whatsapp" size={16} />}
                        aria-label={`WhatsApp about ${s.name}`}
                      >
                        WhatsApp
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Section>

      <CtaBand whatsappText="Hello, I need help with a Janseva Kendra service." />
    </>
  );
}
