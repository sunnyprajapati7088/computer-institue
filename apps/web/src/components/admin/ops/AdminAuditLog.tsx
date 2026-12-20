"use client";

import type { AuditLogDto, Paginated } from "@vc/shared";
import { useState, type FormEvent } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { DataTable, TD } from "../table/DataTable";
import { listApiPath, useListParams, type ListParams } from "../table/useListParams";
import { formatDateTime } from "./format";
import { ListSection } from "./ListSection";
import { PageHeader } from "./PageHeader";

export const AUDIT_PAGE_SIZE = 50;
const SPEC = { action: { default: "" }, entity: { default: "" }, from: { default: "" }, to: { default: "" } };
const KEYS = ["action", "entity", "from", "to"] as const;
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

const humanKey = (k: string) => k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_.]/g, " ").replace(/^./, (c) => c.toUpperCase());

function metaValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v) && v.every((x) => typeof x !== "object")) return v.join(", ");
  return JSON.stringify(v);
}

/** Audit meta as "Key: value" lines (e.g. { from: "NEW", to: "CONFIRMED" } → "From: NEW", "To: CONFIRMED"). */
export function MetaList({ meta }: { meta?: Record<string, unknown> }) {
  const entries = Object.entries(meta ?? {});
  if (entries.length === 0) return <span className="text-ink-soft">—</span>;
  return (
    <dl className="space-y-0.5">
      {entries.map(([k, v]) => (
        <div key={k} className="flex flex-wrap gap-x-1">
          <dt className="font-semibold text-ink-soft">{humanKey(k)}:</dt>
          <dd className="min-w-0 break-all">{metaValue(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Filters({ params, onApply }: { params: ListParams | null; onApply: (next: Record<string, string>) => void }) {
  const [error, setError] = useState<string | null>(null);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const next = Object.fromEntries(KEYS.map((k) => [k, (f[k] ?? "").trim().slice(0, 60)]));
    if ((next.from && !isDate(next.from)) || (next.to && !isDate(next.to))) return setError("Enter dates as YYYY-MM-DD.");
    if (next.from && next.to && next.from > next.to) return setError("The From date must be on or before the To date.");
    setError(null);
    onApply(next);
  }
  // Re-mount the form when the URL filters change (e.g. Clear), so the inputs show them.
  const key = params ? KEYS.map((k) => params[k]).join("|") : "loading";
  return (
    <form key={key} onSubmit={submit} noValidate aria-label="Filter the audit log" className="space-y-4" data-testid="audit-filters">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))] xl:grid-cols-[repeat(4,minmax(0,1fr))]">
        <Field label="Action" hint="For example course.update">
          <Input name="action" defaultValue={params?.action ?? ""} maxLength={60} autoComplete="off" />
        </Field>
        <Field label="Entity" hint="For example course, user">
          <Input name="entity" defaultValue={params?.entity ?? ""} maxLength={60} autoComplete="off" />
        </Field>
        <Field label="From date" error={error}>
          <Input name="from" type="date" defaultValue={params?.from ?? ""} />
        </Field>
        <Field label="To date">
          <Input name="to" type="date" defaultValue={params?.to ?? ""} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" leftIcon={<Icon name="search" size={16} />}>
          Apply filters
        </Button>
        {params && KEYS.some((k) => params[k]) ? (
          <Button variant="outline" onClick={() => onApply({ action: "", entity: "", from: "", to: "" })}>
            Clear filters
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** /admin/audit-log (ADMIN only): who changed what; filters action / entity / date range (India dates), paging. */
export function AdminAuditLog() {
  const { params, update } = useListParams(SPEC);
  const q = usePortalQuery<Paginated<AuditLogDto>>(params ? listApiPath("/admin/audit-logs", params, AUDIT_PAGE_SIZE, KEYS) : null);

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Log" titleHi="गतिविधि लॉग" />
      <Card>
        <Filters params={params} onApply={(next) => update(next)} />
      </Card>
      <ListSection title="Audit log" {...q} onPage={(p) => update({ page: String(p) })} emptyTitle="No entries match these filters" emptyHint="Try a wider date range or clear the filters.">
        {(items) => (
          <DataTable caption="Audit log" columns={["When", "Who", "Action", "Record", "Details"]}>
            {items.map((a) => (
              <tr key={a.id} data-testid="audit-row" data-action={a.action}>
                <th scope="row" className={`${TD} text-left font-normal whitespace-nowrap`}>
                  {formatDateTime(a.createdAt)}
                </th>
                <td className={`${TD} break-all`}>{a.actorEmail ?? <span className="text-ink-soft">System or deleted user</span>}</td>
                <td className={TD}>
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{a.action}</code>
                </td>
                <td className={TD}>
                  <span className="block">{a.entity}</span>
                  {a.entityId ? <span className="block text-xs break-all text-ink-soft">{a.entityId}</span> : null}
                </td>
                <td className={`${TD} max-w-sm`}>
                  <MetaList meta={a.meta} />
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </ListSection>
    </div>
  );
}
