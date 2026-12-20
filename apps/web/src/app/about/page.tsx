import type { Metadata } from "next";
import { SITE, fullAddress, telLink, whatsappLink } from "@vc/shared";
import { FeatureCard } from "@/components/site/FeatureCard";
import { PageHero } from "@/components/site/PageHero";
import { Section } from "@/components/site/Section";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ABOUT_INTRO, ABOUT_INTRO_HI, ABOUT_STATS, ABOUT_STORY, ABOUT_STORY_HI, ABOUT_VALUES } from "@/lib/content";
import { formatPhone } from "@/lib/phone";
import { mapsLink, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "About Us",
  description:
    "Vishal Computers Seohara: a multi-service centre for computer education, Janseva Kendra services and custom stamps on Palanpur Road, Seohara (Bijnor).",
  path: "/about",
});

export default function AboutPage() {
  return (
    <>
      <PageHero title="About Us" titleHi="हमारे बारे में" breadcrumbs={[{ label: "About Us" }]} intro={ABOUT_INTRO} />

      <Section tone="surface" labelledBy="story-title">
        <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <SectionHeading id="story-title" align="left" eyebrow={SITE.name} title="Our Story" />
            {ABOUT_STORY.map((p) => (
              <p key={p.slice(0, 24)} className="mt-4 text-lg text-ink-soft">
                {p}
              </p>
            ))}
            <p lang="hi" className="mt-4 text-ink-soft">
              {ABOUT_INTRO_HI} {ABOUT_STORY_HI}
            </p>
          </div>
          <dl className="grid content-start gap-4 sm:grid-cols-3 lg:grid-cols-1">
            {ABOUT_STATS.map((s) => (
              <div key={s.label} className="flex flex-col-reverse rounded-lg bg-navy-950 p-5 ring-1 ring-white/10">
                <dt className="mt-1 text-white/80">{s.label}</dt>
                <dd className="font-heading text-4xl font-bold text-accent-400 tabular-nums">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Section>

      <Section labelledBy="values-title">
        <SectionHeading id="values-title" eyebrow="Our Values" eyebrowHi="हमारे मूल्य" title="What We Stand For" />
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ABOUT_VALUES.map((v) => (
            <li key={v.title}>
              <FeatureCard icon={v.icon} title={v.title}>
                {v.text}
              </FeatureCard>
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="surface" labelledBy="visit-title">
        <Card padding="lg" className="grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-center">
          <div>
            <h2 id="visit-title" className="text-2xl font-bold sm:text-3xl">
              Visit Us Today
            </h2>
            <p lang="hi" className="mt-1 font-semibold text-accent-700">
              आज ही हमसे मिलें
            </p>
            <address className="mt-5 space-y-3 not-italic">
              <p className="flex gap-3">
                <Icon name="mapPin" size={20} className="mt-0.5 shrink-0 text-brand-700" />
                <span>{fullAddress()}</span>
              </p>
              <p className="flex gap-3">
                <Icon name="clock" size={20} className="mt-0.5 shrink-0 text-brand-700" />
                <span>{SITE.hoursLong}</span>
              </p>
              <p className="flex gap-3">
                <Icon name="phone" size={20} className="mt-0.5 shrink-0 text-brand-700" />
                <span>{SITE.phones.map(formatPhone).join(" / ")}</span>
              </p>
            </address>
          </div>
          <div className="flex flex-col gap-3">
            <Button href="/contact" fullWidth>
              Contact Us
            </Button>
            <Button href={telLink(SITE.phones[0])} variant="outline" fullWidth leftIcon={<Icon name="phone" size={18} />}>
              Call {formatPhone(SITE.phones[0])}
            </Button>
            <Button href={whatsappLink("Hello, I would like to visit your centre.")} variant="whatsapp" fullWidth leftIcon={<Icon name="whatsapp" size={18} />}>
              WhatsApp
            </Button>
            <Button href={mapsLink()} variant="outline" fullWidth leftIcon={<Icon name="mapPin" size={18} />}>
              Open in Google Maps
            </Button>
          </div>
        </Card>
      </Section>
    </>
  );
}
