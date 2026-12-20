"use client";

import { sendNotificationSchema, type AdminNotificationRowDto, type Paginated } from "@vc/shared";
import { useRef, useState, type FormEvent } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPost } from "@/lib/api";
import { cn } from "@/lib/cn";
import { focusFirstInvalid, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { DataTable, TD } from "../table/DataTable";
import { listApiPath, useListParams } from "../table/useListParams";
import { ConfirmDialog } from "./ConfirmDialog";
import { writeError } from "./errors";
import { formatDateTime } from "./format";
import { ListSection } from "./ListSection";
import { Notice } from "./Notice";
import { PageHeader } from "./PageHeader";

export const NOTIFICATIONS_PAGE_SIZE = 20;
const SPEC = {};

type Audience = "ALL" | "STUDENT";
interface Draft {
  audience: Audience;
  regNo?: string;
  title: string;
  body: string;
}

/** /admin/notifications: send a message to all students (with a confirm step) or to one student by Reg No; history below. */
export function AdminNotifications() {
  const { params, update } = useListParams(SPEC);
  const history = usePortalQuery<Paginated<AdminNotificationRowDto>>(params ? listApiPath("/admin/notifications", params, NOTIFICATIONS_PAGE_SIZE, []) : null);
  const formRef = useRef<HTMLFormElement>(null);
  const [audience, setAudience] = useState<Audience>("ALL");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function send(draft: Draft) {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await apiPost<{ sent: number }>("/admin/notifications", draft);
      setConfirm(null);
      formRef.current?.reset();
      setAudience("ALL");
      setNotice(`Notification sent to ${res.sent} ${res.sent === 1 ? "student" : "students"}.`);
      history.reload();
    } catch (err) {
      setConfirm(null);
      const e = writeError(err);
      if (!e) return;
      if (e.fields) {
        setErrors(e.fields);
        focusFirstInvalid(formRef.current, e.fields);
        setFormError("Please correct the highlighted fields.");
      } else if (e.status === 404 && draft.audience === "STUDENT") {
        const next = { regNo: e.message || "No student has this Registration No" };
        setErrors(next);
        focusFirstInvalid(formRef.current, next);
      } else setFormError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const raw = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const input = { audience, title: raw.title ?? "", body: raw.body ?? "", ...(audience === "STUDENT" ? { regNo: raw.regNo ?? "" } : {}) };
    const parsed = sendNotificationSchema.safeParse(input);
    setNotice(null);
    setFormError(null);
    if (!parsed.success) {
      const next = zodFieldErrors(parsed.error);
      setErrors(next);
      focusFirstInvalid(form, next);
      return;
    }
    setErrors({});
    const draft: Draft = { ...parsed.data };
    if (draft.audience === "ALL") setConfirm(draft);
    else void send(draft);
  }

  const radio = (value: Audience, label: string, hint: string) => (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3",
        audience === value ? "border-brand-600 bg-brand-50" : "border-border-strong bg-surface",
      )}
    >
      <input type="radio" name="audience" value={value} checked={audience === value} onChange={() => setAudience(value)} className="mt-1 size-4 accent-brand-600" />
      <span>
        <span className="block font-semibold text-navy-900">{label}</span>
        <span className="block text-sm text-ink-soft">{hint}</span>
      </span>
    </label>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Notifications" titleHi="सूचनाएँ" />

      <Card padding="lg">
        <h2 className="mb-4 text-lg font-bold">Send a notification</h2>
        <form ref={formRef} noValidate onSubmit={onSubmit} className="max-w-2xl space-y-5" data-testid="notification-form">
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-semibold text-navy-900">Send to</legend>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
              {radio("ALL", "All students", "Every verified student")}
              {radio("STUDENT", "One student", "By Registration No")}
            </div>
          </fieldset>
          {audience === "STUDENT" ? (
            <Field label="Registration No" hint="For example VCS26-000123" required error={errors.regNo}>
              <Input name="regNo" autoComplete="off" maxLength={16} className="uppercase" />
            </Field>
          ) : null}
          <Field label="Title" required error={errors.title}>
            <Input name="title" maxLength={150} autoComplete="off" />
          </Field>
          <Field label="Message" required error={errors.body} hint="Up to 2000 characters. Students see it in their dashboard.">
            <Textarea name="body" rows={5} maxLength={2000} />
          </Field>
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <Button type="submit" loading={busy} leftIcon={<Icon name="mail" size={16} />} data-testid="notification-send">
            {busy ? "Sending…" : "Send notification"}
          </Button>
        </form>
      </Card>

      <Notice message={notice} />

      <section aria-labelledby="notif-history" className="space-y-3" data-testid="notification-history">
        <h2 id="notif-history" className="text-lg font-bold">
          Sent notifications
        </h2>
        <ListSection title="Sent notifications" {...history} onPage={(p) => update({ page: String(p) })} emptyTitle="Nothing sent yet" emptyHint="Notifications you send appear here.">
          {(items) => (
            <DataTable caption="Sent notifications" columns={["Title and message", "Sent to", "Recipients", "Sent"]}>
              {items.map((n, i) => (
                <tr key={`${n.sentAt}-${i}`} data-testid="notification-history-row" data-audience={n.audience}>
                  <th scope="row" className={`${TD} max-w-md text-left font-normal`}>
                    <span className="block font-semibold">{n.title}</span>
                    <span className="line-clamp-3 block break-words whitespace-pre-wrap text-ink-soft">{n.body}</span>
                  </th>
                  <td className={TD}>
                    {n.audience === "ALL" ? (
                      "All students"
                    ) : (
                      <>
                        <span className="block">{n.studentName ?? "One student"}</span>
                        {n.regNo ? <span className="block text-ink-soft tabular-nums">{n.regNo}</span> : null}
                      </>
                    )}
                  </td>
                  <td className={`${TD} tabular-nums`}>{n.recipients}</td>
                  <td className={`${TD} whitespace-nowrap`}>{formatDateTime(n.sentAt)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </ListSection>
      </section>

      {confirm ? (
        <ConfirmDialog
          title="Send to every student?"
          confirmLabel="Yes, send to all students"
          busyLabel="Sending…"
          busy={busy}
          onConfirm={() => void send(confirm)}
          onClose={() => setConfirm(null)}
        >
          &ldquo;{confirm.title}&rdquo; will go to every verified student. It cannot be taken back once sent.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
