"use client";

import { COURSE_CATEGORIES, COURSE_CATEGORY_LABEL, type CourseCategory, type CourseDto } from "@vc/shared";
import { useMemo, useState } from "react";
import { CourseCard } from "@/components/site/CourseCard";
import { cn } from "@/lib/cn";

/** All courses with a category filter (client-side; the full list is in the static HTML). */
export function CourseExplorer({ courses }: { courses: CourseDto[] }) {
  const [category, setCategory] = useState<CourseCategory | "ALL">("ALL");
  const categories = useMemo(
    () => COURSE_CATEGORIES.filter((c) => courses.some((course) => course.category === c)),
    [courses],
  );
  const shown = category === "ALL" ? courses : courses.filter((c) => c.category === category);

  const chip = (value: CourseCategory | "ALL", label: string, count: number) => (
    <li key={value}>
      <button
        type="button"
        aria-pressed={category === value}
        onClick={() => setCategory(value)}
        className={cn(
          "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 font-heading text-sm font-semibold transition-colors",
          category === value
            ? "border-brand-600 bg-brand-600 text-white"
            : "border-border-strong bg-surface text-navy-900 hover:border-brand-600 hover:text-brand-700",
        )}
      >
        {label}
        <span className={cn("text-xs", category === value ? "text-white" : "text-ink-soft")}>({count})</span>
      </button>
    </li>
  );

  return (
    <div>
      <div role="group" aria-label="Filter courses by category">
        <ul className="flex flex-wrap justify-center gap-2">
          {chip("ALL", "All", courses.length)}
          {categories.map((c) => chip(c, COURSE_CATEGORY_LABEL[c], courses.filter((x) => x.category === c).length))}
        </ul>
      </div>
      <p className="sr-only" aria-live="polite">
        Showing {shown.length} {shown.length === 1 ? "course" : "courses"}
      </p>
      <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((c) => (
          <li key={c.slug}>
            <CourseCard course={c} />
          </li>
        ))}
      </ul>
    </div>
  );
}
