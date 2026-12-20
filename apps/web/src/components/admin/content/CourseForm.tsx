"use client";

import {
  COURSE_CATEGORIES,
  COURSE_CATEGORY_LABEL,
  courseSchema,
  courseUpdateSchema,
  type AdminCourseDto,
  type CourseCategory,
} from "@vc/shared";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPatch, apiPost } from "@/lib/api";
import { FormError, useWriteForm, validate } from "./common";

interface CourseFormState {
  slug: string;
  name: string;
  nameHi: string;
  category: CourseCategory | "";
  durationMonths: string;
  fee: string;
  description: string;
  syllabus: string[];
  popular: boolean;
  isActive: boolean;
  sort: string;
}

const EMPTY: CourseFormState = {
  slug: "",
  name: "",
  nameHi: "",
  category: "",
  durationMonths: "",
  fee: "",
  description: "",
  syllabus: [""],
  popular: false,
  isActive: true,
  sort: "0",
};

function fromCourse(c: AdminCourseDto): CourseFormState {
  return {
    slug: c.slug,
    name: c.name,
    nameHi: c.nameHi,
    category: c.category,
    durationMonths: String(c.durationMonths),
    fee: String(c.fee),
    description: c.description,
    syllabus: c.syllabus.length > 0 ? [...c.syllabus] : [""],
    popular: c.popular,
    isActive: c.isActive,
    sort: String(c.sort),
  };
}

/** "Tally Prime with GST" → "tally-prime-with-gst" (suggestion while the slug field is untouched). */
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

const MAX_SYLLABUS = 40;

/**
 * Add / edit a course (courseSchema). The slug is the course's web address (/courses/<slug>): set once on create,
 * shown read-only on edit (the API does not accept a new one).
 */
export function CourseForm({
  course,
  onClose,
  onSaved,
}: {
  /** Undefined = add a new course. */
  course?: AdminCourseDto;
  onClose: () => void;
  onSaved: (saved: AdminCourseDto, created: boolean) => void;
}) {
  const editing = Boolean(course);
  const [v, setV] = useState<CourseFormState>(() => (course ? fromCourse(course) : EMPTY));
  const [slugTouched, setSlugTouched] = useState(editing);
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, formError, busy, submit } = useWriteForm();

  const set = <K extends keyof CourseFormState>(k: K, value: CourseFormState[K]) => setV((s) => ({ ...s, [k]: value }));

  function onName(name: string) {
    setV((s) => ({ ...s, name, ...(slugTouched ? {} : { slug: slugify(name) }) }));
  }

  function setItem(i: number, text: string) {
    setV((s) => ({ ...s, syllabus: s.syllabus.map((x, j) => (j === i ? text : x)) }));
  }
  function addItem() {
    setV((s) => ({ ...s, syllabus: [...s.syllabus, ""] }));
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>(`[name="syllabus.${v.syllabus.length}"]`)?.focus());
  }
  function removeItem(i: number) {
    setV((s) => ({ ...s, syllabus: s.syllabus.length > 1 ? s.syllabus.filter((_, j) => j !== i) : [""] }));
  }
  function moveItem(i: number, dir: -1 | 1) {
    setV((s) => {
      const j = i + dir;
      if (j < 0 || j >= s.syllabus.length) return s;
      const next = [...s.syllabus];
      [next[i], next[j]] = [next[j], next[i]];
      return { ...s, syllabus: next };
    });
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = {
      name: v.name,
      nameHi: v.nameHi,
      category: v.category,
      durationMonths: v.durationMonths,
      fee: v.fee,
      description: v.description,
      syllabus: v.syllabus.map((x) => x.trim()).filter(Boolean),
      popular: v.popular,
      isActive: v.isActive,
      sort: v.sort === "" ? "0" : v.sort,
    };
    void submit(
      formRef.current,
      () => {
        const r = editing ? validate(courseUpdateSchema, body) : validate(courseSchema, { ...body, slug: v.slug });
        // Friendlier messages than the schema's for empty number/select fields.
        const extra = {
          ...(v.fee.trim() === "" ? { fee: "Fee is required (enter 0 for a free course)" } : {}),
          ...(v.durationMonths.trim() === "" ? { durationMonths: "Duration is required" } : {}),
          ...(v.category === "" ? { category: "Choose a category" } : {}),
        };
        if (Object.keys(extra).length === 0) return r;
        return { ok: false, errors: { ...(r.ok ? {} : r.errors), ...extra } };
      },
      async (data) => {
        const saved = editing
          ? await apiPatch<AdminCourseDto>(`/admin/courses/${encodeURIComponent(course!.slug)}`, data)
          : await apiPost<AdminCourseDto>("/admin/courses", data);
        onSaved(saved, !editing);
      },
    );
  }

  return (
    <Dialog title={editing ? `Edit ${course!.name}` : "Add a course"} onClose={onClose} busy={busy} className="max-w-2xl">
      <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-5" data-testid="course-form">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Course name" required error={errors.name}>
            <Input name="name" value={v.name} onChange={(e) => onName(e.target.value)} maxLength={120} autoComplete="off" />
          </Field>
          <Field label="Hindi name" required error={errors.nameHi}>
            <Input name="nameHi" lang="hi" value={v.nameHi} onChange={(e) => set("nameHi", e.target.value)} maxLength={120} autoComplete="off" />
          </Field>
        </div>

        {editing ? (
          <div className="rounded-md border border-border bg-muted p-3 text-sm" data-testid="course-slug-locked">
            <p className="font-semibold text-navy-900">Web address</p>
            <p className="break-all tabular-nums">/courses/{course!.slug}</p>
            <p className="text-ink-soft">The web address was set when the course was added and cannot be changed (links and admissions use it).</p>
          </div>
        ) : (
          <Field
            label="Web address (slug)"
            required
            error={errors.slug}
            hint={
              <>
                The course page will be <span className="break-all">/courses/{v.slug || "your-slug"}</span>. Lower-case letters, numbers and
                hyphens. It cannot be changed later.
              </>
            }
          >
            <Input
              name="slug"
              value={v.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value);
              }}
              maxLength={80}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" required error={errors.category}>
            <Select
              name="category"
              value={v.category}
              onChange={(e) => set("category", e.target.value as CourseCategory)}
              placeholder="Choose a category"
              options={COURSE_CATEGORIES.map((c) => ({ value: c, label: COURSE_CATEGORY_LABEL[c] }))}
            />
          </Field>
          <Field label="Duration (months)" required error={errors.durationMonths}>
            <Input name="durationMonths" type="number" inputMode="numeric" min={1} max={60} value={v.durationMonths} onChange={(e) => set("durationMonths", e.target.value)} />
          </Field>
          <Field label="Fee (₹)" required error={errors.fee} hint="Whole rupees. 0 for a free course.">
            <Input name="fee" type="number" inputMode="numeric" min={0} max={1000000} value={v.fee} onChange={(e) => set("fee", e.target.value)} />
          </Field>
          <Field label="Sort order" error={errors.sort} hint="Lower numbers are listed first.">
            <Input name="sort" type="number" inputMode="numeric" min={0} max={9999} value={v.sort} onChange={(e) => set("sort", e.target.value)} />
          </Field>
        </div>

        <Field label="Description" required error={errors.description} hint="10 to 2000 characters. Shown on the course page.">
          <Textarea name="description" rows={4} maxLength={2000} value={v.description} onChange={(e) => set("description", e.target.value)} />
        </Field>

        <fieldset className="space-y-2" aria-describedby="syllabus-hint">
          <legend className="text-sm font-semibold text-navy-900">Syllabus</legend>
          <p id="syllabus-hint" className="text-sm text-ink-soft">
            One topic per line, in teaching order (up to {MAX_SYLLABUS}). Empty lines are ignored.
          </p>
          <ol className="space-y-2" data-testid="syllabus-list">
            {v.syllabus.map((item, i) => {
              const err = errors[`syllabus.${i}`];
              const errId = `syllabus-${i}-error`;
              return (
                <li key={i} className="space-y-1">
                  <div className="flex items-center gap-1">
                    <span aria-hidden="true" className="w-6 shrink-0 text-right text-sm text-ink-soft tabular-nums">
                      {i + 1}.
                    </span>
                    <Input
                      name={`syllabus.${i}`}
                      aria-label={`Syllabus topic ${i + 1}`}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? errId : undefined}
                      value={item}
                      maxLength={200}
                      onChange={(e) => setItem(i, e.target.value)}
                      className="min-w-0"
                    />
                    <button type="button" onClick={() => moveItem(i, -1)} disabled={i === 0} aria-label={`Move topic ${i + 1} up`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-soft hover:bg-muted disabled:opacity-40">
                      <Icon name="chevronDown" size={18} className="rotate-180" />
                    </button>
                    <button type="button" onClick={() => moveItem(i, 1)} disabled={i === v.syllabus.length - 1} aria-label={`Move topic ${i + 1} down`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-soft hover:bg-muted disabled:opacity-40">
                      <Icon name="chevronDown" size={18} />
                    </button>
                    <button type="button" onClick={() => removeItem(i)} aria-label={`Remove topic ${i + 1}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-danger-700 hover:bg-danger-50">
                      <Icon name="close" size={18} />
                    </button>
                  </div>
                  {err ? (
                    <p id={errId} className="pl-7 text-sm font-medium text-danger-700">
                      {err}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {errors.syllabus && !Object.keys(errors).some((k) => k.startsWith("syllabus.")) ? (
            <p className="text-sm font-medium text-danger-700">{errors.syllabus}</p>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={addItem} disabled={v.syllabus.length >= MAX_SYLLABUS} leftIcon={<Icon name="clipboard" size={16} />}>
            Add topic
          </Button>
        </fieldset>

        <div className="space-y-3">
          <Checkbox name="popular" label="Popular course (highlighted on the home page)" checked={v.popular} onChange={(e) => set("popular", e.target.checked)} />
          <Checkbox
            name="isActive"
            label="Active (shown on the site and open for new admissions)"
            checked={v.isActive}
            onChange={(e) => set("isActive", e.target.checked)}
          />
        </div>

        <FormError message={formError} />

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} data-testid="course-save">
            {editing ? "Save changes" : "Add course"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
