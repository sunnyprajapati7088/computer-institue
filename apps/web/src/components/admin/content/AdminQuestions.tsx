"use client";

import type { AdminExamDto, AdminQuestionDto, Paginated } from "@vc/shared";
import { useState, type FormEvent } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiDelete, apiPatch } from "@/lib/api";
import { ActiveBadge, ConfirmDialog, LoadState, NotFoundPanel, PageHeading, SuccessNotice, TableRegion, TD, TH, THEAD } from "./common";
import { NoQuestionsBadge } from "./AdminExams";
import { CsvImport, OptionList } from "./CsvImport";
import { QuestionForm } from "./QuestionForm";

export const QUESTIONS_PAGE_SIZE = 20;

type ActiveFilter = "all" | "true" | "false";

interface Filters {
  q: string;
  active: ActiveFilter;
  page: number;
}

function questionsPath(examId: string, f: Filters) {
  const qs = new URLSearchParams();
  if (f.q) qs.set("q", f.q);
  if (f.active !== "all") qs.set("active", f.active);
  qs.set("page", String(f.page));
  qs.set("limit", String(QUESTIONS_PAGE_SIZE));
  return `/admin/exams/${encodeURIComponent(examId)}/questions?${qs}`;
}

const notFound = <NotFoundPanel what="Exam" backHref="/admin/exams" backLabel="Back to exams" />;

/** /admin/exams/[id]/questions (ADMIN only): search, filter, page, add / edit / switch off / delete, CSV import & export. */
export function AdminQuestions({ examId }: { examId: string }) {
  const exams = usePortalQuery<AdminExamDto[]>("/admin/exams");
  const [filters, setFilters] = useState<Filters>({ q: "", active: "all", page: 1 });
  const [qInput, setQInput] = useState("");
  const list = usePortalQuery<Paginated<AdminQuestionDto>>(questionsPath(examId, filters));
  const [editing, setEditing] = useState<AdminQuestionDto | "new" | null>(null);
  const [toggling, setToggling] = useState<AdminQuestionDto | null>(null);
  const [deleting, setDeleting] = useState<AdminQuestionDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const exam = exams.data?.find((e) => e.id === examId);
  if (exams.errorStatus === 403 || list.errorStatus === 403) return LoadState({ data: null, error: "", errorStatus: 403, reload: exams.reload });
  if ((exams.data && !exam) || list.errorStatus === 404) return notFound;
  const examState = LoadState({ data: exams.data, error: exams.error, errorStatus: exams.errorStatus, reload: exams.reload });
  if (examState) return examState;

  const refresh = () => {
    list.reload();
    exams.reload();
  };

  function update(next: Partial<Filters>) {
    setFilters((f) => ({ ...f, ...next }));
    setNotice(null);
  }

  function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    update({ q: qInput.trim().slice(0, 80), page: 1 });
  }

  const data = list.data;
  const total = data?.total ?? 0;
  const page = data?.page ?? filters.page;
  const limit = data?.limit ?? QUESTIONS_PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  const e = exam!;

  return (
    <div className="space-y-6">
      <Button href="/admin/exams" variant="outline" size="sm" leftIcon={<Icon name="chevronLeft" size={16} />}>
        All exams
      </Button>
      <PageHeading
        title={`Questions: ${e.courseName}`}
        intro={
          <>
            {e.activeQuestions} active of {e.totalQuestions} questions. Each attempt draws {e.questionCount} at random ({e.durationMin} min, pass{" "}
            {e.passPercent}%). A question that has been used in an attempt can only be switched off, not deleted.
          </>
        }
        actions={
          <Button onClick={() => setEditing("new")} leftIcon={<Icon name="clipboard" size={18} />} data-testid="add-question">
            Add question
          </Button>
        }
      />
      {e.activeQuestions === 0 ? (
        <p>
          <NoQuestionsBadge /> <span className="text-sm text-ink-soft">Students cannot take this exam until it has active questions.</span>
        </p>
      ) : null}

      <SuccessNotice message={notice} />

      <CsvImport
        examId={examId}
        fileSlug={e.courseSlug}
        onImported={(r) => {
          setNotice(`Imported ${r.added} ${r.added === 1 ? "question" : "questions"}.`);
          refresh();
        }}
      />

      <Card>
        <form role="search" aria-label="Filter questions" onSubmit={onSearch} className="grid gap-4 md:grid-cols-[12rem_minmax(0,1fr)_auto] md:items-end">
          <Field label="Show">
            <Select
              name="active"
              value={filters.active}
              onChange={(ev) => update({ active: ev.target.value as ActiveFilter, page: 1 })}
              options={[
                { value: "all", label: "All questions" },
                { value: "true", label: "Active only" },
                { value: "false", label: "Switched off only" },
              ]}
            />
          </Field>
          <Field label="Search" hint="Words from the question text">
            <Input name="q" type="search" value={qInput} onChange={(ev) => setQInput(ev.target.value)} maxLength={80} autoComplete="off" />
          </Field>
          <div className="flex gap-2 md:mb-[1.85rem]">
            <Button type="submit" leftIcon={<Icon name="search" size={16} />}>
              Search
            </Button>
            {filters.q ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setQInput("");
                  update({ q: "", page: 1 });
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </form>
      </Card>

      {list.error && list.errorStatus !== 404 ? (
        LoadState({ data: null, error: list.error, errorStatus: list.errorStatus, reload: list.reload })
      ) : (
        <section aria-labelledby="questions-results" aria-busy={list.loading || undefined} className="space-y-3">
          <h2 id="questions-results" className="sr-only">
            Questions
          </h2>
          <p className="text-sm text-ink-soft" aria-live="polite">
            {data ? (total === 0 ? "No questions found." : `Showing ${from}–${to} of ${total}`) : "Loading questions…"}
          </p>
          {!data ? (
            LoadState({ data: null, error: null, errorStatus: null, reload: list.reload })
          ) : data.items.length === 0 ? (
            <Card className="text-center" data-testid="admin-empty">
              <p className="font-semibold">No questions here yet.</p>
              <p className="text-sm text-ink-soft">{filters.q || filters.active !== "all" ? "Try another filter." : "Add a question or import a CSV file."}</p>
            </Card>
          ) : (
            <TableRegion label="Questions table">
              <table className="w-full min-w-[52rem] text-left">
                <caption className="sr-only">Questions with their options (correct answer marked), status and use</caption>
                <thead className={THEAD}>
                  <tr>
                    <th scope="col" className={TH}>Question</th>
                    <th scope="col" className={TH}>Options</th>
                    <th scope="col" className={TH}>Status</th>
                    <th scope="col" className={TH}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((q) => (
                    <tr key={q.id} data-testid="question-row" data-used={q.used} data-active={String(q.isActive)} data-id={q.id}>
                      <td className={`${TD} max-w-md`}>
                        <span className="block font-semibold break-words text-ink">{q.text}</span>
                        {q.textHi ? (
                          <span lang="hi" className="block text-sm break-words text-ink-soft">
                            {q.textHi}
                          </span>
                        ) : null}
                      </td>
                      <td className={`${TD} text-sm`}>
                        <OptionList options={q.options} correctIndex={q.correctIndex} />
                      </td>
                      <td className={`${TD} text-sm`}>
                        <ActiveBadge active={q.isActive} />
                        <span className="mt-1 block text-ink-soft">{q.used === 0 ? "Never used" : `Used in ${q.used} ${q.used === 1 ? "attempt" : "attempts"}`}</span>
                      </td>
                      <td className={TD}>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => setEditing(q)} aria-label={`Edit question: ${q.text}`}>
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant={q.isActive ? "outline" : "success"}
                            onClick={() => setToggling(q)}
                            aria-label={`${q.isActive ? "Switch off" : "Switch on"} question: ${q.text}`}
                            data-testid="question-toggle"
                          >
                            {q.isActive ? "Switch off" : "Switch on"}
                          </Button>
                          {q.used === 0 ? (
                            <Button size="sm" variant="danger" onClick={() => setDeleting(q)} aria-label={`Delete question: ${q.text}`} data-testid="question-delete">
                              Delete
                            </Button>
                          ) : (
                            <p className="w-full max-w-48 text-right text-xs text-ink-soft" data-testid="question-no-delete">
                              Used in an exam, so it can only be switched off (results keep it).
                            </p>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
          )}

          {data && total > limit ? (
            <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" size="sm" disabled={page <= 1 || list.loading} onClick={() => update({ page: page - 1 })} leftIcon={<Icon name="chevronLeft" size={16} />}>
                Previous
              </Button>
              <p className="text-sm text-ink-soft" aria-current="page">
                Page {page} of {pages}
              </p>
              <Button variant="outline" size="sm" disabled={page >= pages || list.loading} onClick={() => update({ page: page + 1 })} rightIcon={<Icon name="chevronRight" size={16} />}>
                Next
              </Button>
            </nav>
          ) : null}
        </section>
      )}

      {editing ? (
        <QuestionForm
          examId={examId}
          question={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(_q, created) => {
            setEditing(null);
            setNotice(created ? "The question has been added." : "The question has been saved.");
            refresh();
          }}
        />
      ) : null}

      {toggling ? (
        <ConfirmDialog
          title={toggling.isActive ? "Switch off this question?" : "Switch on this question?"}
          description={<span className="break-words">{toggling.text}</span>}
          confirmLabel={toggling.isActive ? "Switch off" : "Switch on"}
          confirmVariant={toggling.isActive ? "danger" : "success"}
          onClose={() => setToggling(null)}
          onConfirm={async () => {
            const saved = await apiPatch<AdminQuestionDto>(`/admin/questions/${encodeURIComponent(toggling.id)}`, { isActive: !toggling.isActive });
            setToggling(null);
            setNotice(saved.isActive ? "The question is active again." : "The question has been switched off. New attempts will not draw it.");
            refresh();
          }}
        >
          <p className="text-sm">
            {toggling.isActive
              ? "New attempts will not draw this question. Results already marked are not changed."
              : "New attempts may draw this question again."}
          </p>
        </ConfirmDialog>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="Delete this question permanently?"
          description={<span className="break-words">{deleting.text}</span>}
          confirmLabel="Delete permanently"
          confirmVariant="danger"
          testId="question-delete-confirm"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await apiDelete(`/admin/questions/${encodeURIComponent(deleting.id)}`);
            setDeleting(null);
            setNotice("The question has been deleted.");
            if (data && data.items.length === 1 && filters.page > 1) update({ page: filters.page - 1 });
            refresh();
          }}
        >
          <p className="text-sm">This question has never been used in an exam. Deleting it is permanent and cannot be undone.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
