"use client";

import { COURSE_CATEGORY_LABEL, formatINR, type AdminCourseDto } from "@vc/shared";
import { useState } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Select } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPatch } from "@/lib/api";
import { ActiveBadge, ConfirmDialog, LoadState, PageHeading, SuccessNotice, TableRegion, TD, TH, THEAD } from "./common";
import { CourseForm } from "./CourseForm";

type Show = "all" | "active" | "inactive";

const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;

/** /admin/courses (ADMIN only): every course incl. switched-off ones; add, edit, switch on/off. */
export function AdminCourses() {
  const { data, error, errorStatus, reload, setData } = usePortalQuery<AdminCourseDto[]>("/admin/courses");
  const [show, setShow] = useState<Show>("all");
  const [editing, setEditing] = useState<AdminCourseDto | "new" | null>(null);
  const [toggling, setToggling] = useState<AdminCourseDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const state = LoadState({ data, error, errorStatus, reload });
  if (errorStatus === 403) return state;

  function replace(saved: AdminCourseDto) {
    if (!data) return;
    const exists = data.some((c) => c.id === saved.id);
    setData(exists ? data.map((c) => (c.id === saved.id ? saved : c)) : [...data, saved].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)));
  }

  const rows = (data ?? []).filter((c) => show === "all" || (show === "active" ? c.isActive : !c.isActive));
  const activeCount = (data ?? []).filter((c) => c.isActive).length;

  return (
    <div className="space-y-6">
      <PageHeading
        title="Courses"
        titleHi="कोर्स"
        intro="Courses shown on the website and offered in the admission form. A switched-off course is hidden from the site and from new admissions; existing admissions keep it. Changes reach the public site within about a minute."
        actions={
          <Button onClick={() => setEditing("new")} leftIcon={<Icon name="graduationCap" size={18} />} data-testid="add-course" disabled={!data}>
            Add course
          </Button>
        }
      />

      <SuccessNotice message={notice} />

      {state ?? (
        <section aria-labelledby="courses-list" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="courses-list" className="text-lg font-semibold">
              {data!.length} courses <span className="font-normal text-ink-soft">({activeCount} active)</span>
            </h2>
            <Field label="Show" className="w-48">
              <Select
                name="show"
                value={show}
                onChange={(e) => setShow(e.target.value as Show)}
                options={[
                  { value: "all", label: "All courses" },
                  { value: "active", label: "Active only" },
                  { value: "inactive", label: "Switched off only" },
                ]}
              />
            </Field>
          </div>

          {rows.length === 0 ? (
            <Card className="text-center" data-testid="admin-empty">
              <p className="font-semibold">No courses to show.</p>
              <p className="text-sm text-ink-soft">{data!.length === 0 ? "Add the first course." : "Try another filter."}</p>
            </Card>
          ) : (
            <TableRegion label="Courses table">
              <table className="w-full min-w-[56rem] text-left">
                <caption className="sr-only">Courses with category, duration, fee, admissions and status</caption>
                <thead className={THEAD}>
                  <tr>
                    <th scope="col" className={TH}>Course</th>
                    <th scope="col" className={TH}>Category</th>
                    <th scope="col" className={TH}>Duration</th>
                    <th scope="col" className={`${TH} text-right`}>Fee</th>
                    <th scope="col" className={`${TH} text-right`}>Admissions</th>
                    <th scope="col" className={TH}>Status</th>
                    <th scope="col" className={TH}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((c) => (
                    <tr key={c.id} data-testid="course-row" data-slug={c.slug} data-active={String(c.isActive)}>
                      <th scope="row" className={`${TD} font-normal`}>
                        <span className="block font-semibold text-ink">{c.name}</span>
                        <span lang="hi" className="block text-sm text-ink-soft">
                          {c.nameHi}
                        </span>
                        <span className="block text-xs break-all text-ink-soft">/courses/{c.slug}</span>
                        {c.popular ? (
                          <Badge tone="accent" className="mt-1">
                            <Icon name="award" size={12} />
                            Popular
                          </Badge>
                        ) : null}
                      </th>
                      <td className={TD}>{COURSE_CATEGORY_LABEL[c.category] ?? c.category}</td>
                      <td className={`${TD} whitespace-nowrap`}>{months(c.durationMonths)}</td>
                      <td className={`${TD} text-right tabular-nums`}>{formatINR(c.fee)}</td>
                      <td className={`${TD} text-right tabular-nums`}>{c.admissions}</td>
                      <td className={TD}>
                        <ActiveBadge active={c.isActive} />
                      </td>
                      <td className={TD}>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant={c.isActive ? "danger" : "success"}
                            onClick={() => setToggling(c)}
                            aria-label={`${c.isActive ? "Switch off" : "Switch on"} ${c.name}`}
                            data-testid="course-toggle"
                          >
                            {c.isActive ? "Switch off" : "Switch on"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
          )}
        </section>
      )}

      {editing ? (
        <CourseForm
          course={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved, created) => {
            replace(saved);
            setEditing(null);
            setNotice(created ? `Course "${saved.name}" has been added.` : `Course "${saved.name}" has been saved.`);
          }}
        />
      ) : null}

      {toggling ? (
        <ConfirmDialog
          title={toggling.isActive ? `Switch off ${toggling.name}?` : `Switch on ${toggling.name}?`}
          testId="course-toggle-confirm"
          confirmLabel={toggling.isActive ? "Switch off course" : "Switch on course"}
          confirmVariant={toggling.isActive ? "danger" : "success"}
          onClose={() => setToggling(null)}
          onConfirm={async () => {
            const saved = await apiPatch<AdminCourseDto>(`/admin/courses/${encodeURIComponent(toggling.slug)}`, { isActive: !toggling.isActive });
            replace(saved);
            setToggling(null);
            setNotice(saved.isActive ? `"${saved.name}" is active again.` : `"${saved.name}" has been switched off.`);
          }}
        >
          <p className="text-sm">
            {toggling.isActive
              ? "The course will be hidden from the website and from new admissions. Students who already applied keep their admission, exam and certificate. You can switch it on again at any time."
              : "The course will be shown on the website again and students can apply for it."}
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
