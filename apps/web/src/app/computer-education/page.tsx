import type { Metadata } from "next";
import { SITE } from "@vc/shared";
import { CourseExplorer } from "@/components/education/CourseExplorer";
import { CtaBand } from "@/components/site/CtaBand";
import { FeatureCard } from "@/components/site/FeatureCard";
import { PageHero } from "@/components/site/PageHero";
import { Section } from "@/components/site/Section";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { EDUCATION_FEATURES, PORTAL_STEPS } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";
import { getCourses } from "@/lib/server-data";

export const metadata: Metadata = pageMetadata({
  title: "Computer Education & Courses",
  description:
    "13 computer courses in Seohara: Basic Computer, MS Office, CCC, DCA, ADCA, Tally Prime with GST, Advanced Excel, typing, Photoshop, CorelDRAW, web designing and C/C++. Fees and duration.",
  path: "/computer-education",
});

export default async function ComputerEducationPage() {
  const courses = await getCourses();
  return (
    <>
      <PageHero
        eyebrow={SITE.educationBrand}
        title="Build a Real Career in Computers"
        titleHi="कंप्यूटर शिक्षा — प्रमाणपत्र, डिप्लोमा और प्रोफेशनल कोर्स"
        breadcrumbs={[{ label: "Computer Education" }]}
        intro="Certificate and diploma courses with practical training, online exams and QR-verified digital certificates. Use the student portal for admission, exams and certificates."
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button href="#courses" variant="accent" size="lg" rightIcon={<Icon name="arrowRight" size={18} />}>
            Browse Courses
          </Button>
          <Button href="/register" variant="ghost-on-dark" size="lg">
            Student Registration
          </Button>
        </div>
      </PageHero>

      <Section tone="surface" labelledBy="institute-title">
        <SectionHeading
          id="institute-title"
          eyebrow="The Institute"
          eyebrowHi="संस्थान"
          title="Learn Practical Computer Skills That Get Jobs"
          intro="Our syllabus targets the skills offices and shops need — typing, accounting, office software, design and programming — in small batches with individual attention."
        />
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {EDUCATION_FEATURES.map((f) => (
            <li key={f.title}>
              <FeatureCard icon={f.icon} title={f.title}>
                {f.text}
              </FeatureCard>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="courses" labelledBy="courses-title" className="scroll-mt-20">
        <SectionHeading
          id="courses-title"
          eyebrow="All Courses"
          eyebrowHi="सभी कोर्स"
          title="Certificate, Diploma & Professional Courses"
          intro="Every course lists its description, syllabus, duration and fee — open a course for full details and admission."
        />
        <div className="mt-8">
          <CourseExplorer courses={courses} />
        </div>
      </Section>

      <Section tone="surface" labelledBy="portal-title">
        <SectionHeading
          id="portal-title"
          eyebrow="Student Portal"
          eyebrowHi="छात्र पोर्टल"
          title="Everything Online, From Admission to Certificate"
          intro="Register once and manage your whole course journey from a personal dashboard."
        />
        <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {PORTAL_STEPS.map((s, i) => (
            <li key={s.title} className="rounded-lg border border-border bg-canvas p-5">
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-accent-400 font-heading font-bold text-navy-950">
                {i + 1}
              </span>
              <h3 className="mt-3 text-base font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm text-ink-soft">{s.text}</p>
            </li>
          ))}
        </ol>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button href="/register" variant="accent">
            Register Now
          </Button>
          <Button href="/login" variant="outline" leftIcon={<Icon name="logIn" size={16} />}>
            Student Login
          </Button>
        </div>
      </Section>

      <CtaBand whatsappText="Hello, I want to know about your computer courses." />
    </>
  );
}
