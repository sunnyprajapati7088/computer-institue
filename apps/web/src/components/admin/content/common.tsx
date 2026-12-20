"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { z } from "zod";
import { isUnauthenticated, redirectToLogin } from "@/components/portal/usePortalQuery";
import { PortalError } from "@/components/portal/PortalError";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, type ButtonVariant } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { isApiRequestError } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { FieldErrors } from "@/lib/forms";

/* ---------- page states ---------- */

/** STAFF (and anyone else without the ADMIN role) gets 403 on the content pages. */
export function AdminOnlyPanel() {
  return (
    <div className="space-y-4" data-testid="admin-only-panel">
      <h1 className="text-2xl font-bold sm:text-3xl">Only administrators can open this page</h1>
      <Alert tone="warning" live={false}>
        Courses, exams, questions, services, stamp types, the gallery and the settings can only be changed by an administrator.
        Ask the institute owner if something here needs to change.
      </Alert>
      <Button href="/admin" variant="outline">
        Back to the admin panel
      </Button>
    </div>
  );
}

export function NotFoundPanel({ what, backHref, backLabel }: { what: string; backHref: string; backLabel: string }) {
  return (
    <div className="space-y-4" data-testid="admin-not-found">
      <h1 className="text-2xl font-bold sm:text-3xl">{what} not found</h1>
      <Alert tone="warning" live={false}>
        It may have been removed, or the link is wrong.
      </Alert>
      <Button href={backHref} variant="outline" leftIcon={<Icon name="chevronLeft" size={16} />}>
        {backLabel}
      </Button>
    </div>
  );
}

/**
 * Renders the shared load states of a content page: 403 → admin-only panel, 404 → not found, other errors with a
 * retry, skeleton while the first load runs. Returns null when the data is there.
 */
export function LoadState({
  data,
  error,
  errorStatus,
  reload,
  notFound,
}: {
  data: unknown;
  error: string | null;
  errorStatus: number | null;
  reload: () => void;
  notFound?: ReactNode;
}) {
  if (errorStatus === 403) return <AdminOnlyPanel />;
  if (errorStatus === 404 && notFound) return <>{notFound}</>;
  if (error) return <PortalError message={error} onRetry={reload} />;
  if (data === null || data === undefined)
    return (
      <Card className="space-y-3" aria-busy="true">
        <p className="sr-only" role="status">
          Loading…
        </p>
        {[1, 2, 3, 4].map((n) => (
          <Skeleton key={n} className="h-10 w-full" />
        ))}
      </Card>
    );
  return null;
}

export function PageHeading({ title, titleHi, intro, actions }: { title: string; titleHi?: string; intro?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {titleHi ? (
          <p lang="hi" className="text-ink-soft">
            {titleHi}
          </p>
        ) : null}
        {intro ? <div className="max-w-3xl text-sm text-ink-soft">{intro}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

/** Success message that takes focus when it appears (screen readers hear it; keyboard users stay in place). */
export function SuccessNotice({ message, testId = "admin-notice" }: { message: string | null; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) ref.current?.focus();
  }, [message]);
  if (!message) return null;
  return (
    <div ref={ref} tabIndex={-1} className="focus:outline-none" data-testid={testId}>
      <Alert tone="success">{message}</Alert>
    </div>
  );
}

/* ---------- tables ---------- */

/**
 * Focusable, named scroll region around a wide table (keyboard users can scroll it; the page itself never
 * scrolls sideways at 375 px). `relative` keeps absolutely positioned children (e.g. sr-only) inside it.
 */
export function TableRegion({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        "relative overflow-x-auto rounded-lg border border-border bg-surface shadow-card focus-visible:outline-3 focus-visible:outline-brand-500",
        className,
      )}
    >
      {children}
    </div>
  );
}

export const TH = "px-3 py-2 text-left font-semibold whitespace-nowrap";
export const TD = "px-3 py-3 align-top";
export const THEAD = "bg-muted text-sm text-navy-900";

/** Active / inactive with an icon and words (never colour alone). */
export function ActiveBadge({ active, on = "Active", off = "Switched off" }: { active: boolean; on?: string; off?: string }) {
  return (
    <Badge tone={active ? "success" : "neutral"} data-status={active ? "active" : "inactive"}>
      <Icon name={active ? "checkCircle" : "xCircle"} size={14} />
      {active ? on : off}
    </Badge>
  );
}

/* ---------- forms ---------- */

/** Every Zod issue keyed by its full dotted path ("options.1", "address.line1") and by its top-level key. */
export function pathErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const full = issue.path.map(String).join(".");
    if (full) out[full] ??= issue.message;
    const top = String(issue.path[0] ?? "");
    if (top) out[top] ??= issue.message;
    if (!full) out._form ??= issue.message;
  }
  return out;
}

/** Focuses the first control (DOM order) whose name has an error. */
export function focusFirstError(form: HTMLFormElement | null, errors: FieldErrors) {
  if (!form) return;
  for (const el of Array.from(form.elements)) {
    const name = (el as HTMLInputElement).name;
    if (name && errors[name] && el instanceof HTMLElement) {
      el.focus();
      return;
    }
  }
}

export interface WriteErrorResult {
  /** Message for the form's error alert. */
  message: string;
  /** Field errors from a 422 (keyed as the API sent them). */
  fields?: FieldErrors;
  status: number;
}

/**
 * Turns a failed write into what the form shows. 401 → goes to login (returns null). 403 → admins only.
 * 404 → gone. 409 / 422 → the server's own message (422 field errors go next to the fields).
 */
export function writeError(err: unknown): WriteErrorResult | null {
  if (isUnauthenticated(err)) {
    redirectToLogin();
    return null;
  }
  if (!isApiRequestError(err)) return { message: "Something went wrong. Please try again.", status: 0 };
  if (err.status === 403 && err.code !== "CSRF_FAILED") return { message: "Only administrators can make this change.", status: 403 };
  if (err.status === 404) return { message: "This item no longer exists. Reload the page to see the current list.", status: 404 };
  if (err.status === 422 && err.fields && Object.keys(err.fields).length > 0) {
    return { message: err.message || "Please correct the highlighted fields.", fields: err.fields, status: 422 };
  }
  return { message: err.message, status: err.status };
}

/* ---------- confirm dialog ---------- */

export interface ConfirmDialogProps {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  confirmVariant?: ButtonVariant;
  /** Runs the action; throw to show the error in the dialog. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
  testId?: string;
}

/** Confirmation with a busy state (no double submits) and the server's error shown inside the dialog. */
export function ConfirmDialog({ title, description, children, confirmLabel, confirmVariant = "primary", onConfirm, onClose, testId }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  async function run() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      const r = writeError(err);
      if (r) setError(r.message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} description={description} onClose={onClose} busy={busy}>
      <div className="space-y-4" data-testid={testId}>
        {children}
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" variant={confirmVariant} loading={busy} onClick={run} data-testid="confirm-action">
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/* ---------- formatting ---------- */

/** Date and time in India time, e.g. "19 Dec 2026, 3:45 pm". */
export function formatDateTimeIST(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** Saves text as a file download in the browser. */
export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- write forms ---------- */

export type Validated<T> = { ok: true; data: T } | { ok: false; errors: FieldErrors };

/** Validates with a Zod schema, returning dotted-path errors. */
export function validate<S extends z.ZodType>(schema: S, value: unknown): Validated<z.output<S>> {
  const r = schema.safeParse(value);
  return r.success ? { ok: true, data: r.data } : { ok: false, errors: pathErrors(r.error) };
}

/**
 * State for a write form: field errors, a form-level error, busy (no double submits). `submit` validates,
 * sends, and maps failures (401 → login, 403/404/409/422 → messages; 422 fields next to the fields).
 */
export function useWriteForm() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  async function submit<T>(form: HTMLFormElement | null, check: () => Validated<T>, send: (data: T) => Promise<void>) {
    if (running.current) return;
    setFormError(null);
    const v = check();
    if (!v.ok) {
      setErrors(v.errors);
      setFormError(v.errors._form ?? "Please correct the highlighted fields.");
      requestAnimationFrame(() => focusFirstError(form, v.errors));
      return;
    }
    setErrors({});
    running.current = true;
    setBusy(true);
    try {
      await send(v.data);
    } catch (err) {
      const r = writeError(err);
      if (r) {
        if (r.fields) {
          setErrors(r.fields);
          requestAnimationFrame(() => focusFirstError(form, r.fields ?? {}));
        }
        setFormError(r.message);
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return { errors, setErrors, formError, setFormError, busy, submit };
}

export function FormError({ message }: { message: string | null }) {
  return message ? (
    <Alert tone="error" className="scroll-mt-24">
      {message}
    </Alert>
  ) : null;
}
