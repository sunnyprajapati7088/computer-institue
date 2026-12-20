import Link from "next/link";
import { COURSE_CATEGORY_LABEL, durationLabel, formatINR, type CourseDto } from "@vc/shared";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

/** Online admission form with this course preselected (logged-out visitors go through /login?next=…). */
export const applyHref = (slug: string) => `/dashboard/admission/new?course=${encodeURIComponent(slug)}`;

/** Course summary card; the whole card is one link to /courses/[slug], plus an "Apply now" link above it. */
export function CourseCard({ course, headingLevel = "h3" }: { course: CourseDto; headingLevel?: "h2" | "h3" }) {
  const Heading = headingLevel;
  return (
    <article className="group relative flex h-full flex-col rounded-lg border border-border bg-surface p-5 shadow-card transition-[box-shadow,transform,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-raised sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="brand">{COURSE_CATEGORY_LABEL[course.category] ?? course.category}</Badge>
        <Badge tone="neutral">
          <Icon name="clock" size={12} />
          {durationLabel(course.durationMonths)}
        </Badge>
        {course.popular ? <Badge tone="accent">Popular</Badge> : null}
      </div>
      <Heading className="mt-3 text-lg font-semibold">
        <Link
          href={`/courses/${course.slug}`}
          className="after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-500"
        >
          {course.name}
        </Link>
      </Heading>
      <p lang="hi" className="text-sm text-ink-soft">
        {course.nameHi}
      </p>
      <p className="mt-2 line-clamp-3 flex-1 text-sm text-ink-soft">{course.description}</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p>
          <span className="sr-only">Fee: </span>
          <span className="font-heading text-xl font-bold text-navy-900">{formatINR(course.fee)}</span>
        </p>
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="inline-flex items-center gap-1 font-heading text-sm font-semibold text-brand-700">
            Details <Icon name="arrowRight" size={16} className="transition-transform group-hover:translate-x-0.5" />
          </span>
          {/* Sits above the card-wide link (z-10), so it is its own target. */}
          <Link
            href={applyHref(course.slug)}
            prefetch={false}
            aria-label={`Apply now for ${course.name}`}
            className={buttonClasses({ variant: "accent", size: "sm", className: "relative z-10" })}
          >
            Apply now
          </Link>
        </div>
      </div>
    </article>
  );
}
