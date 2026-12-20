"use client";

import { questionSchema, type AdminQuestionDto } from "@vc/shared";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPatch, apiPost } from "@/lib/api";
import { cn } from "@/lib/cn";
import { FormError, useWriteForm, validate } from "./common";
import { LETTERS } from "./csv";

/**
 * Add / edit a question: English text, optional Hindi text, exactly 4 different options and one correct option
 * (radio group), active. POST /admin/exams/:id/questions or PATCH /admin/questions/:id.
 */
export function QuestionForm({
  examId,
  question,
  onClose,
  onSaved,
}: {
  examId: string;
  question?: AdminQuestionDto;
  onClose: () => void;
  onSaved: (q: AdminQuestionDto, created: boolean) => void;
}) {
  const editing = Boolean(question);
  const [text, setText] = useState(question?.text ?? "");
  const [textHi, setTextHi] = useState(question?.textHi ?? "");
  const [options, setOptions] = useState<string[]>(() => (question ? [...question.options, "", "", "", ""].slice(0, 4) : ["", "", "", ""]));
  const [correct, setCorrect] = useState<number | null>(question ? question.correctIndex : null);
  const [isActive, setIsActive] = useState(question?.isActive ?? true);
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, formError, busy, submit } = useWriteForm();

  const optionError = (i: number) => errors[`options.${i}`];
  const hasItemErrors = [0, 1, 2, 3].some((i) => optionError(i));
  const groupOptionsError = !hasItemErrors ? errors.options : undefined;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submit(
      formRef.current,
      () => {
        const r = validate(questionSchema, { text, textHi, options, correctIndex: correct ?? 0, isActive });
        if (correct !== null) return r;
        return { ok: false as const, errors: { ...(r.ok ? {} : r.errors), correctIndex: "Choose the correct option" } };
      },
      async (data) => {
        const body = { ...data, textHi: data.textHi ?? (editing ? "" : undefined) };
        const saved = editing
          ? await apiPatch<AdminQuestionDto>(`/admin/questions/${encodeURIComponent(question!.id)}`, body)
          : await apiPost<AdminQuestionDto>(`/admin/exams/${encodeURIComponent(examId)}/questions`, body);
        onSaved(saved, !editing);
      },
    );
  }

  return (
    <Dialog title={editing ? "Edit question" : "Add a question"} onClose={onClose} busy={busy} className="max-w-2xl">
      <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-5" data-testid="question-form">
        {editing && question!.used > 0 ? (
          <p className="text-sm text-ink-soft">Editing does not change attempts that were already marked.</p>
        ) : null}
        <Field label="Question" required error={errors.text}>
          <Textarea name="text" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Field label="Question in Hindi" hint="Optional. Shown under the English text." error={errors.textHi}>
          <Textarea name="textHi" lang="hi" rows={2} maxLength={1000} value={textHi} onChange={(e) => setTextHi(e.target.value)} />
        </Field>

        <fieldset className="space-y-3" aria-describedby={groupOptionsError ? "options-error" : "options-hint"}>
          <legend className="text-sm font-semibold text-navy-900">
            Options<span aria-hidden="true" className="ml-0.5 text-danger-600">*</span>
          </legend>
          <p id="options-hint" className="text-sm text-ink-soft">
            Exactly 4 options, all different.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {options.map((o, i) => (
              <Field key={i} label={`Option ${LETTERS[i]}`} required error={optionError(i)}>
                <Input
                  name={`options.${i}`}
                  value={o}
                  maxLength={300}
                  onChange={(e) => setOptions((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                  autoComplete="off"
                />
              </Field>
            ))}
          </div>
          {groupOptionsError ? (
            <p id="options-error" className="flex items-start gap-1.5 text-sm font-medium text-danger-700" data-testid="options-error">
              <Icon name="xCircle" size={16} className="mt-0.5 shrink-0" />
              {groupOptionsError}
            </p>
          ) : null}
        </fieldset>

        <fieldset className="space-y-2" aria-describedby={errors.correctIndex ? "correct-error" : undefined} aria-invalid={errors.correctIndex ? true : undefined}>
          <legend className="text-sm font-semibold text-navy-900">
            Correct answer<span aria-hidden="true" className="ml-0.5 text-danger-600">*</span>
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {options.map((o, i) => (
              <label
                key={i}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm",
                  correct === i ? "border-success-700 bg-success-50" : "border-border-strong",
                )}
              >
                <input
                  type="radio"
                  name="correctIndex"
                  value={i}
                  checked={correct === i}
                  onChange={() => setCorrect(i)}
                  className="size-5 shrink-0 accent-brand-600"
                />
                <span className="min-w-0 break-words">
                  <span className="font-semibold">{LETTERS[i]}</span>
                  {o.trim() ? `: ${o.trim()}` : ""}
                  {correct === i ? <span className="font-semibold text-success-700"> (correct)</span> : null}
                </span>
              </label>
            ))}
          </div>
          {errors.correctIndex ? (
            <p id="correct-error" className="flex items-start gap-1.5 text-sm font-medium text-danger-700">
              <Icon name="xCircle" size={16} className="mt-0.5 shrink-0" />
              {errors.correctIndex}
            </p>
          ) : null}
        </fieldset>

        <Checkbox name="isActive" label="Active (can be drawn in new attempts)" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />

        <FormError message={formError} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} data-testid="question-save">
            {editing ? "Save question" : "Add question"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
