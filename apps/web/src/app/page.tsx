import type { Metadata } from "next";
import { SITE } from "@vc/shared";
import { Hero } from "@/components/home/Hero";
import { CourseCard } from "@/components/site/CourseCard";
import { CtaBand } from "@/components/site/CtaBand";
import { FeatureCard } from "@/components/site/FeatureCard";
import { Section } from "@/components/site/Section";
import { JsonLd } from "@/components/seo/JsonLd";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ABOUT_HIGHLIGHTS, ABOUT_INTRO, ABOUT_INTRO_HI, HOME_SERVICES, WHY_CHOOSE_US } from "@/lib/content";
import { localBusinessJsonLd } from "@/lib/seo";
import { getCourses } from "@/lib/server-data";

export const metadata: Metadata = {
  title: { absolute: `${SITE.name} | Computer Education, Janseva Kendra & Stamps` },
  description:
    "Computer courses (CCC, DCA, ADCA, Tally, typing, design), Janseva Kendra services (Aadhaar, PAN, certificates) and custom rubber stamps in Seohara, Bijnor.",
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const courses = await getCourses();
  const popular = courses.filter((c) => c.popular).slice(0, 6);
  const shown = popular.length > 0 ? popular : courses.slice(0, 6);

  return (
    <>
      <JsonLd data={localBusinessJsonLd()} />
      <Hero />

      <Section tone="surface" labelledBy="services-title">
        <SectionHeading
          id="services-title"
          eyebrow="Our Services"
          eyebrowHi="हमारी सेवाएँ"
          title="Three Businesses, One Trusted Centre"
          intro={`${SITE.name} runs three independent services under one roof — each with its own dedicated team and facilities.`}
        />
        <ul className="mt-10 grid gap-5 md:grid-cols-3">
          {HOME_SERVICES.map((s) => (
            <li key={s.href}>
              <Card interactive className="flex h-full flex-col">
                <span className="inline-flex size-14 items-center justify-center rounded-lg bg-navy-950 text-accent-400">
                  <Icon name={s.icon} size={28} />
                </span>
                <h3 className="mt-5 text-lg font-bold">{s.title}</h3>
                <p lang="hi" className="font-semibold text-accent-700">
                  {s.titleHi}
                </p>
                <p className="mt-2 flex-1 text-ink-soft">{s.text}</p>
                <Button
                  href={s.href}
                  variant="outline"
                  className="mt-5 self-start"
                  rightIcon={<Icon name="arrowRight" size={16} />}
                >
                  {s.cta}
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy="about-title">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <SectionHeading
              id="about-title"
              align="left"
              eyebrow="About Us"
              eyebrowHi="हमारे बारे में"
              title="A Trusted Name in Seohara Since Day One"
            />
            <p className="mt-4 text-lg text-ink-soft">{ABOUT_INTRO}</p>
            <p lang="hi" className="mt-3 text-ink-soft">
              {ABOUT_INTRO_HI}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Button href="/about" rightIcon={<Icon name="arrowRight" size={16} />}>
                More About Us
              </Button>
              <p className="font-heading font-semibold text-navy-900">
                <span className="text-2xl text-brand-700">{SITE.studentsServed}</span> students trained &amp; served
              </p>
            </div>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {ABOUT_HIGHLIGHTS.map((h) => (
              <li key={h.title}>
                <FeatureCard icon={h.icon} title={h.title}>
                  {h.text}
                </FeatureCard>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section tone="surface" labelledBy="popular-title">
        <SectionHeading
          id="popular-title"
          eyebrow="Popular Courses"
          eyebrowHi="लोकप्रिय कोर्स"
          title="Start Your Computer Career"
          intro="Practical, job-focused courses with an online exam and a QR-verified certificate."
        />
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((c) => (
            <li key={c.slug}>
              <CourseCard course={c} />
            </li>
          ))}
        </ul>
        <div className="mt-8 text-center">
          <Button href="/computer-education" variant="outline" rightIcon={<Icon name="arrowRight" size={16} />}>
            View All {courses.length} Courses
          </Button>
        </div>
      </Section>

      <Section labelledBy="why-title">
        <SectionHeading
          id="why-title"
          eyebrow="Why Choose Us"
          eyebrowHi="हमें क्यों चुनें"
          title="Everything You Need Under One Roof"
        />
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {WHY_CHOOSE_US.map((f) => (
            <li key={f.title}>
              <FeatureCard icon={f.icon} title={f.title}>
                {f.text}
              </FeatureCard>
            </li>
          ))}
        </ul>
      </Section>

      <CtaBand />
    </>
  );
}
