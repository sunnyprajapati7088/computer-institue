"use client";

import { examSettingsSchema, type AdminExamDto } from "@vc/shared";
import { useRef, useState, type FormEvent } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Checkbox, Field, Input } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPatch } from "@/lib/api";
import { ActiveBadge, FormError, LoadState, PageHeading, SuccessNotice, TableRegion, TD, TH, THEAD, useWriteForm, validate } from "./common";

/** Warning shown for an exam that students cannot take yet. */
export function NoQuestionsBadge() {
  return (
    <Badge tone="warning" data-testid="no-questions-badge">
      <Icon name="alertTriangle" size={14} />
      No active questions
    </Badge>
  );
}

/** Edit duration, number of questions, pass mark and on/off (examSettingsSchema). Affects new attempts only. */
export function ExamSettingsDialog({ exam, onClose, onSaved }: { exam: AdminExamDto; onClose: () => void; onSaved: (e: AdminExamDto) => void }) {
  const [v, setV] = useState({
    durationMin: String(exam.durationMin),
    questionCount: String(exam.questionCount),
    passPercent: String(exam.passPercent),
    isActive: exam.isActive,
  });
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, formError, busy, submit } = useWriteForm();
  const set = (k: keyof typeof v, value: string | boolean) => setV((s) => ({ ...s, [k]: value }));

  const required = (k: "durationMin" | "questionCount" | "passPercent", label: string) => (v[k].trim() === "" ? { [k]: `${label} is required` } : {});

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submit(
      formRef.current,
      () => {
        const empty = { ...required("durationMin", "Time limit"), ...required("questionCount", "Number of questions"), ...required("passPercent", "Pass mark") };
        const r = validate(examSettingsSchema, v);
        if (Object.keys(empty).length === 0) return r;
        return { ok: false as const, errors: { ...(r.ok ? {} : r.errors), ...empty } };
      },
      async (data) => onSaved(await apiPatch<AdminExamDto>(`/admin/exams/${encodeURIComponent(exam.id)}`, data)),
    );
  }

  const count = Number(v.questionCount);
  const short = Number.isFinite(count) && count > exam.activeQuestions;

  return (
    <Dialog title={`Exam settings: ${exam.courseName}`} onClose={onClose} busy={busy}>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-4" data-testid="exam-settings">
        <Alert tone="info" live={false}>
          Changes apply to new attempts only. Students already in the exam keep their time limit, and finished results keep the pass mark
          they were marked with.
        </Alert>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Time limit (minutes)" required error={errors.durationMin} hint="1 to 180">
            <Input name="durationMin" type="number" inputMode="numeric" min={1} max={180} value={v.durationMin} onChange={(e) => set("durationMin", e.target.value)} />
          </Field>
          <Field label="Questions per attempt" required error={errors.questionCount} hint="1 to 200">
            <Input name="questionCount" type="number" inputMode="numeric" min={1} max={200} value={v.questionCount} onChange={(e) => set("questionCount", e.target.value)} />
          </Field>
          <Field label="Pass mark (%)" required error={errors.passPercent} hint="1 to 100">
            <Input name="passPercent" type="number" inputMode="numeric" min={1} max={100} value={v.passPercent} onChange={(e) => set("passPercent", e.target.value)} />
          </Field>
        </div>
        {short ? (
          <p className="text-sm text-warning-700" data-testid="exam-short-warning">
            <Icon name="alertTriangle" size={14} className="mr-1 inline" />
            Only {exam.activeQuestions} active questions: each attempt will get all of them until you add more.
          </p>
        ) : null}
        <Checkbox
          name="isActive"
          label="Exam is open (students with an approved admission can start it)"
          checked={v.isActive}
          onChange={(e) => set("isActive", e.target.checked)}
        />
        <FormError message={formError} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} data-testid="exam-settings-save">
            Save settings
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** /admin/exams (ADMIN only): one exam per course, its questions and settings. */
export function AdminExams() {
  const { data, error, errorStatus, reload, setData } = usePortalQuery<AdminExamDto[]>("/admin/exams");
  const [editing, setEditing] = useState<AdminExamDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const state = LoadState({ data, error, errorStatus, reload });
  if (errorStatus === 403) return state;
  const empty = (data ?? []).filter((e) => e.activeQuestions === 0).length;

  return (
    <div className="space-y-6">
      <PageHeading
        title="Exams"
        titleHi="परीक्षा"
        intro="Every course has one online exam. Each attempt draws its questions at random from the course's active questions."
      />
      <SuccessNotice message={notice} />
      {state ?? (
        <section aria-labelledby="exams-list" className="space-y-3">
          <h2 id="exams-list" className="sr-only">
            Exams
          </h2>
          {empty > 0 ? (
            <Alert tone="warning" live={false}>
              {empty === 1 ? "1 exam has" : `${empty} exams have`} no active questions. Students cannot take {empty === 1 ? "it" : "them"} until you add
              questions.
            </Alert>
          ) : null}
          {data!.length === 0 ? (
            <Card className="text-center" data-testid="admin-empty">
              No exams yet. An exam is created with each new course.
            </Card>
          ) : (
            <TableRegion label="Exams table">
              <table className="w-full min-w-[52rem] text-left">
                <caption className="sr-only">Exams with their questions, attempts and settings</caption>
                <thead className={THEAD}>
                  <tr>
                    <th scope="col" className={TH}>Course</th>
                    <th scope="col" className={TH}>Questions (active / total)</th>
                    <th scope="col" className={`${TH} text-right`}>Attempts</th>
                    <th scope="col" className={TH}>Settings</th>
                    <th scope="col" className={TH}>Status</th>
                    <th scope="col" className={TH}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data!.map((e) => (
                    <tr key={e.id} data-testid="exam-row" data-course={e.courseSlug} data-id={e.id}>
                      <th scope="row" className={`${TD} font-normal`}>
                        <span className="block font-semibold text-ink">{e.courseName}</span>
                        {!e.courseActive ? <span className="block text-sm text-ink-soft">Course is switched off</span> : null}
                      </th>
                      <td className={TD}>
                        <span className="tabular-nums">
                          {e.activeQuestions} / {e.totalQuestions}
                        </span>
                        {e.activeQuestions === 0 ? (
                          <span className="mt-1 block">
                            <NoQuestionsBadge />
                          </span>
                        ) : null}
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>{e.attempts}</td>
                      <td className={`${TD} text-sm`}>
                        <span className="block">{e.durationMin} min</span>
                        <span className="block">{e.questionCount} questions</span>
                        <span className="block">Pass {e.passPercent}%</span>
                      </td>
                      <td className={TD}>
                        <ActiveBadge active={e.isActive} on="Open" off="Closed" />
                      </td>
                      <td className={TD}>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => setEditing(e)} aria-label={`Edit exam settings for ${e.courseName}`} data-testid="exam-settings-open">
                            Settings
                          </Button>
                          <Button size="sm" href={`/admin/exams/${encodeURIComponent(e.id)}/questions`} aria-label={`Questions for ${e.courseName}`} data-testid="exam-questions-link">
                            Questions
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
        <ExamSettingsDialog
          exam={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            if (data) setData(data.map((x) => (x.id === saved.id ? saved : x)));
            setEditing(null);
            setNotice(`Exam settings for ${saved.courseName} have been saved. They apply to new attempts.`);
          }}
        />
      ) : null}
    </div>
  );
}
