import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { COURSE_CATEGORY_LABEL, SITE, durationLabel, formatINR, telLink, whatsappLink } from "@vc/shared";
import { CourseCard, applyHref } from "@/components/site/CourseCard";
import { PageHero } from "@/components/site/PageHero";
import { Section } from "@/components/site/Section";
import { JsonLd } from "@/components/seo/JsonLd";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { formatPhone } from "@/lib/phone";
import { courseJsonLd, pageMetadata } from "@/lib/seo";
import { getCourse, getCourses } from "@/lib/server-data";

/**
 * Every course is prerendered (fully static). The slug is awaited outside <Suspense> on purpose so an
 * unknown slug blocks and returns a real 404 status via notFound() instead of a streamed 200 + noindex.
 * That is a blocking route for unlisted slugs only, so opt out of instant-navigation validation.
 */
export const instant = false;

export async function generateStaticParams() {
  const courses = await getCourses();
  return courses.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/courses/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const course = await getCourse(slug);
  if (!course) return { title: "Course not found" };
  return pageMetadata({
    title: `${course.name} Course — ${durationLabel(course.durationMonths)}, ${formatINR(course.fee)}`,
    description: `${course.description} Duration ${durationLabel(course.durationMonths)}, fee ${formatINR(course.fee)} at ${SITE.name}.`,
    path: `/courses/${course.slug}`,
  });
}

export default async function CoursePage({ params }: PageProps<"/courses/[slug]">) {
  const { slug } = await params;
  const course = await getCourse(slug);
  if (!course) notFound();

  const related = (await getCourses()).filter((c) => c.slug !== course.slug && c.category === course.category).slice(0, 3);
  const duration = durationLabel(course.durationMonths);
  const category = COURSE_CATEGORY_LABEL[course.category] ?? course.category;

  return (
    <>
      <JsonLd data={courseJsonLd(course)} />
      <PageHero
        eyebrow={SITE.educationBrand}
        title={course.name}
        titleHi={course.nameHi}
        breadcrumbs={[{ label: "Courses", href: "/computer-education" }, { label: course.name }]}
      >
        <div className="flex flex-wrap gap-2">
          <Badge tone="on-dark">
            <Icon name="clock" size={12} /> {duration}
          </Badge>
          <Badge tone="on-dark">{category}</Badge>
          <Badge tone="on-dark">Fees: {formatINR(course.fee)}</Badge>
        </div>
      </PageHero>

      <Section tone="surface">
        <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
          <div>
            <h2 className="text-2xl font-bold">Course Description</h2>
            <p className="mt-3 text-lg text-ink-soft">{course.description}</p>

            <h2 className="mt-10 text-2xl font-bold">Syllabus</h2>
            <ol className="mt-4 grid gap-3 sm:grid-cols-2">
              {course.syllabus.map((topic, i) => (
                <li key={topic} className="flex gap-3 rounded-md border border-border bg-canvas p-4">
                  <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
                    {i + 1}
                  </span>
                  <span>{topic}</span>
                </li>
              ))}
            </ol>
          </div>

          <aside aria-labelledby="fee-title" className="lg:sticky lg:top-24 lg:self-start">
            <Card padding="lg" className="border-brand-200">
              <h2 id="fee-title" className="text-base font-semibold text-ink-soft">
                Course Fees
              </h2>
              <p className="font-heading text-4xl font-bold text-navy-900">{formatINR(course.fee)}</p>
              <dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-soft">Duration</dt>
                  <dd className="font-semibold">{duration}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-soft">Category</dt>
                  <dd className="font-semibold">{category}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-soft">Certificate</dt>
                  <dd className="font-semibold">After online exam</dd>
                </div>
              </dl>
              <div className="mt-6 flex flex-col gap-3">
                <Button href={applyHref(course.slug)} variant="accent" fullWidth prefetch={false} rightIcon={<Icon name="arrowRight" size={18} />}>
                  Apply for Admission
                </Button>
                <p className="-my-2 text-center text-sm text-ink-soft">
                  New student?{" "}
                  <Link href="/register" className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline">
                    Register first
                  </Link>
                </p>
                <Button
                  href={whatsappLink(`Hello, I want to know about the ${course.name} course (${duration}, ${formatINR(course.fee)}).`)}
                  variant="whatsapp"
                  fullWidth
                  leftIcon={<Icon name="whatsapp" size={18} />}
                >
                  Enquire on WhatsApp
                </Button>
                <Button href={telLink(SITE.phones[0])} variant="outline" fullWidth leftIcon={<Icon name="phone" size={18} />}>
                  Call {formatPhone(SITE.phones[0])}
                </Button>
              </div>
              <Alert tone="info" live={false} className="mt-5">
                Admission is confirmed only after the institute approves your application.
              </Alert>
            </Card>
          </aside>
        </div>
      </Section>

      {related.length > 0 ? (
        <Section labelledBy="related-title">
          <h2 id="related-title" className="text-2xl font-bold">
            More {category} Courses
          </h2>
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((c) => (
              <li key={c.slug}>
                <CourseCard course={c} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
