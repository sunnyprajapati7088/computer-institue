"use client";

import { createStaffSchema, updateStaffSchema, type AdminUserDto } from "@vc/shared";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiDelete, apiPatch, apiPost } from "@/lib/api";
import { focusFirstInvalid, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { DataTable, TD } from "../table/DataTable";
import { EmptyState } from "../table/EmptyState";
import { QueryError } from "../table/QueryError";
import { ConfirmDialog } from "./ConfirmDialog";
import { writeError } from "./errors";
import { formatDateTime } from "./format";
import { Notice } from "./Notice";
import { PageHeader } from "./PageHeader";
import { StaffPasswordField } from "./StaffPasswordField";

type StaffRole = AdminUserDto["role"];
const ROLE_LABEL: Record<StaffRole, string> = { ADMIN: "Administrator", STAFF: "Staff" };
const ROLE_OPTIONS = [
  { value: "STAFF", label: "Staff (daily work)" },
  { value: "ADMIN", label: "Administrator (everything)" },
];

/** Explains the API's 409 rules for staff accounts. */
export const LAST_ADMIN_HELP =
  "There must always be at least one administrator, and nobody can change their own role or remove themselves. Make another user an administrator first.";

function conflictMessage(message: string, status: number) {
  return status === 409 ? `${message} ${LAST_ADMIN_HELP}` : message;
}

function AddUserDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (u: AdminUserDto) => void }) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const parsed = createStaffSchema.safeParse(Object.fromEntries(new FormData(form)));
    setFormError(null);
    if (!parsed.success) {
      const next = zodFieldErrors(parsed.error);
      setErrors(next);
      focusFirstInvalid(form, next);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      onCreated(await apiPost<AdminUserDto>("/admin/users", parsed.data));
    } catch (err) {
      const w = writeError(err);
      if (!w) return;
      if (w.fields) {
        setErrors(w.fields);
        focusFirstInvalid(form, w.fields);
      } else if (w.status === 409) {
        setErrors({ email: w.message });
        focusFirstInvalid(form, { email: w.message });
      } else setFormError(w.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Add staff member" onClose={onClose} busy={busy} description="The account can sign in straight away with this email and password.">
      <form noValidate onSubmit={onSubmit} className="space-y-4" data-testid="add-user-form">
        <Field label="Email" required error={errors.email}>
          <Input name="email" type="email" autoComplete="off" maxLength={254} />
        </Field>
        <Field label="Role" required error={errors.role}>
          <Select name="role" defaultValue="STAFF" options={ROLE_OPTIONS} />
        </Field>
        <StaffPasswordField name="password" label="Password" error={errors.password} />
        {formError ? <Alert tone="error">{formError}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} data-testid="add-user-submit">
            {busy ? "Adding…" : "Add staff member"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, onClose, onDone }: { user: AdminUserDto; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const parsed = updateStaffSchema.safeParse({ newPassword: String(new FormData(form).get("newPassword") ?? "") });
    setFormError(null);
    if (!parsed.success) {
      const msg = zodFieldErrors(parsed.error).newPassword ?? "Use at least 12 characters";
      setError(msg);
      focusFirstInvalid(form, { newPassword: msg });
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await apiPatch(`/admin/users/${encodeURIComponent(user.id)}`, parsed.data);
      onDone();
    } catch (err) {
      const w = writeError(err);
      if (!w) return;
      if (w.fields?.newPassword) setError(w.fields.newPassword);
      else setFormError(conflictMessage(w.message, w.status));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Reset password for ${user.email}`} onClose={onClose} busy={busy} description="They will be signed out everywhere and must sign in with the new password.">
      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <StaffPasswordField name="newPassword" label="New password" error={error} />
        {formError ? <Alert tone="error">{formError}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} data-testid="reset-password-submit">
            {busy ? "Saving…" : "Set new password"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

type Action = { kind: "add" } | { kind: "role"; user: AdminUserDto } | { kind: "password"; user: AdminUserDto } | { kind: "remove"; user: AdminUserDto };

/** /admin/users (ADMIN only): staff accounts; add, change role, reset password, remove. Your own row has no self-destructive actions. */
export function AdminUsers() {
  const { data, error, errorStatus, loading, reload, setData } = usePortalQuery<AdminUserDto[]>("/admin/users");
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const busyRef = useRef(false);

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader title="Staff Users" />
        <QueryError error={error} status={errorStatus} onRetry={reload} />
      </div>
    );
  }

  function close() {
    setAction(null);
    setActionError(null);
  }

  function done(message: string) {
    setAction(null);
    setActionError(null);
    setNotice(message);
  }

  async function run(fn: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      const w = writeError(err);
      if (w) setActionError(conflictMessage(w.message, w.status));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const changeRole = (user: AdminUserDto) =>
    run(async () => {
      const role: StaffRole = user.role === "ADMIN" ? "STAFF" : "ADMIN";
      const updated = await apiPatch<AdminUserDto>(`/admin/users/${encodeURIComponent(user.id)}`, { role });
      if (data) setData(data.map((u) => (u.id === user.id ? { ...u, ...updated } : u)));
      done(`${user.email} is now ${ROLE_LABEL[updated.role ?? role].toLowerCase()}.`);
    });

  const remove = (user: AdminUserDto) =>
    run(async () => {
      await apiDelete(`/admin/users/${encodeURIComponent(user.id)}`);
      if (data) setData(data.filter((u) => u.id !== user.id));
      done(`${user.email} has been removed.`);
    });

  return (
    <div className="space-y-6">
      <PageHeader title="Staff Users" titleHi="स्टाफ खाते">
        <Button leftIcon={<Icon name="user" size={16} />} onClick={() => setAction({ kind: "add" })} data-testid="add-user">
          Add staff member
        </Button>
      </PageHeader>
      <Alert tone="info" live={false}>
        Staff can handle admissions, students, results, certificates, enquiries, stamp orders and notifications. Administrators can also edit
        content and settings, manage staff and read the audit log.
      </Alert>
      <Notice message={notice} />

      <section aria-label="Staff accounts" aria-busy={loading || undefined}>
        {!data ? (
          <Card className="space-y-3">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-10 w-full" />
            ))}
          </Card>
        ) : data.length === 0 ? (
          <EmptyState title="No staff accounts" icon="users" />
        ) : (
          <DataTable caption="Staff accounts" columns={["Email", "Role", "Last sign-in", "Account", { label: "Actions", srOnly: true }]}>
            {data.map((u) => (
              <tr key={u.id} data-testid="user-row" data-role={u.role} data-me={u.isMe || undefined}>
                <th scope="row" className={`${TD} text-left font-semibold break-all`}>
                  {u.email}
                  {u.isMe ? (
                    <Badge tone="brand" className="ml-2">
                      You
                    </Badge>
                  ) : null}
                </th>
                <td className={TD}>
                  <Badge tone={u.role === "ADMIN" ? "accent" : "neutral"} data-testid="user-role">
                    <Icon name={u.role === "ADMIN" ? "shieldCheck" : "user"} size={12} />
                    {ROLE_LABEL[u.role]}
                  </Badge>
                </td>
                <td className={`${TD} whitespace-nowrap`}>{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</td>
                <td className={TD}>
                  {u.locked ? (
                    <Badge tone="danger">
                      <Icon name="lock" size={12} />
                      Locked
                    </Badge>
                  ) : (
                    <Badge tone="success">
                      <Icon name="checkCircle" size={12} />
                      Active
                    </Badge>
                  )}
                </td>
                <td className={TD}>
                  {u.isMe ? (
                    <p className="max-w-xs text-ink-soft">
                      This is you. Change your own password on <Link href="/admin/account" className="text-brand-700 underline">My account</Link>.
                    </p>
                  ) : (
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setAction({ kind: "role", user: u })} data-testid="user-role-action">
                        {u.role === "ADMIN" ? "Make staff" : "Make administrator"}
                        <span className="sr-only"> ({u.email})</span>
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setAction({ kind: "password", user: u })} data-testid="user-reset-password">
                        Reset password<span className="sr-only"> for {u.email}</span>
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => setAction({ kind: "remove", user: u })} data-testid="user-remove">
                        Remove<span className="sr-only"> {u.email}</span>
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </section>

      {action?.kind === "add" ? (
        <AddUserDialog
          onClose={close}
          onCreated={(u) => {
            if (data) setData([...data, u]);
            done(`${u.email} has been added as ${ROLE_LABEL[u.role].toLowerCase()}. Give them the password in person.`);
          }}
        />
      ) : null}
      {action?.kind === "password" ? (
        <ResetPasswordDialog user={action.user} onClose={close} onDone={() => done(`New password set for ${action.user.email}. They have been signed out everywhere.`)} />
      ) : null}
      {action?.kind === "role" ? (
        <ConfirmDialog
          title={action.user.role === "ADMIN" ? "Make this user staff?" : "Make this user an administrator?"}
          confirmLabel={action.user.role === "ADMIN" ? "Make staff" : "Make administrator"}
          busyLabel="Saving…"
          busy={busy}
          error={actionError}
          onConfirm={() => void changeRole(action.user)}
          onClose={close}
        >
          {action.user.role === "ADMIN"
            ? `${action.user.email} will no longer be able to edit content, settings or staff accounts.`
            : `${action.user.email} will be able to change everything, including content, settings and staff accounts.`}{" "}
          They will be signed out and must sign in again.
        </ConfirmDialog>
      ) : null}
      {action?.kind === "remove" ? (
        <ConfirmDialog
          title="Remove this staff member?"
          confirmLabel="Remove permanently"
          busyLabel="Removing…"
          variant="danger"
          busy={busy}
          error={actionError}
          onConfirm={() => void remove(action.user)}
          onClose={close}
        >
          {action.user.email} will be deleted permanently and signed out of every device straight away. This cannot be undone; the audit log
          keeps their past actions as &ldquo;deleted user&rdquo;.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
