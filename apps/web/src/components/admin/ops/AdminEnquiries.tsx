"use client";

import { ENQUIRY_STATUSES, type AdminEnquiryDto, type EnquiryStatus, type Paginated } from "@vc/shared";
import { Fragment, useState } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Select } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPatch } from "@/lib/api";
import { formatPhone } from "@/lib/phone";
import { DataTable, TD } from "../table/DataTable";
import { SearchBox } from "../table/SearchBox";
import { StatusFilter, statusOptions } from "../table/StatusFilter";
import { listApiPath, useListParams } from "../table/useListParams";
import { writeError } from "./errors";
import { ENQUIRY_STATUS_META, formatDateTime } from "./format";
import { ListSection } from "./ListSection";
import { Notice } from "./Notice";
import { PageHeader } from "./PageHeader";
import { StatusPill } from "./StatusPill";

export const ENQUIRIES_PAGE_SIZE = 20;
const SPEC = { status: { default: "ALL", allowed: ["ALL", ...ENQUIRY_STATUSES], upper: true } };
const OPTIONS = statusOptions(ENQUIRY_STATUSES, (s) => ENQUIRY_STATUS_META[s].label);
const COLUMNS = ["Name", "Contact", "Subject", "Received", "Status", { label: "Message", srOnly: true }] as const;

function EnquiryDetail({ enquiry, onSaved }: { enquiry: AdminEnquiryDto; onSaved: (e: AdminEnquiryDto) => void }) {
  const [status, setStatus] = useState<EnquiryStatus>(enquiry.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy || status === enquiry.status) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await apiPatch<AdminEnquiryDto>(`/admin/enquiries/${encodeURIComponent(enquiry.id)}`, { status }));
    } catch (err) {
      const e = writeError(err);
      if (e) setError(e.fields?.status ?? e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-navy-900">Message</p>
        <p className="mt-1 break-words whitespace-pre-wrap text-ink" data-testid="enquiry-message">
          {enquiry.message}
        </p>
      </div>
      <div className="space-y-2">
        <Field label="Change status" error={error}>
          <Select name="status" value={status} onChange={(e) => setStatus(e.target.value as EnquiryStatus)} options={OPTIONS.slice(1)} data-testid="enquiry-status-select" />
        </Field>
        <Button size="sm" onClick={save} loading={busy} disabled={status === enquiry.status} data-testid="enquiry-save">
          {busy ? "Saving…" : "Save status"}
        </Button>
      </div>
    </div>
  );
}

/** /admin/enquiries: website enquiries; status filter, search, paging; expand a row to read it and change its status. */
export function AdminEnquiries() {
  const { params, update } = useListParams(SPEC);
  const q = usePortalQuery<Paginated<AdminEnquiryDto>>(params ? listApiPath("/admin/enquiries", params, ENQUIRIES_PAGE_SIZE, ["status"]) : null);
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function onSaved(updated: AdminEnquiryDto) {
    if (q.data) q.setData({ ...q.data, items: q.data.items.map((e) => (e.id === updated.id ? updated : e)) });
    setNotice(`Enquiry from ${updated.name} marked as ${ENQUIRY_STATUS_META[updated.status].label}.`);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Enquiries" titleHi="पूछताछ" />
      <Card>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[14rem_minmax(0,1fr)] md:items-start">
          <StatusFilter
            value={params?.status ?? "ALL"}
            options={OPTIONS}
            onChange={(v) => {
              setNotice(null);
              update({ status: v });
            }}
          />
          <SearchBox value={params?.q ?? ""} onSearch={(text) => update({ q: text })} hint="Name, phone, email or message" />
        </div>
      </Card>
      <Notice message={notice} />
      <ListSection title="Enquiries" {...q} onPage={(p) => update({ page: String(p) })} emptyTitle="No enquiries match these filters" emptyHint="Try another status or clear the search.">
        {(items) => (
          <DataTable caption="Enquiries" columns={COLUMNS}>
            {items.map((e) => {
              const expanded = open === e.id;
              const panelId = `enquiry-${e.id}`;
              return (
                <Fragment key={e.id}>
                  <tr data-testid="enquiry-row" data-status={e.status}>
                    <th scope="row" className={`${TD} text-left font-semibold`}>
                      {e.name}
                    </th>
                    <td className={TD}>
                      <a href={`tel:+91${e.phone}`} className="block whitespace-nowrap text-brand-700 tabular-nums hover:underline">
                        {formatPhone(e.phone)}
                      </a>
                      {e.email ? (
                        <a href={`mailto:${e.email}`} className="block break-all text-brand-700 hover:underline">
                          {e.email}
                        </a>
                      ) : null}
                    </td>
                    <td className={TD}>{e.subject}</td>
                    <td className={`${TD} whitespace-nowrap`}>{formatDateTime(e.createdAt)}</td>
                    <td className={TD}>
                      <StatusPill meta={ENQUIRY_STATUS_META[e.status]} status={e.status} testId="enquiry-status" />
                    </td>
                    <td className={`${TD} text-right`}>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-expanded={expanded}
                        aria-controls={expanded ? panelId : undefined}
                        onClick={() => setOpen(expanded ? null : e.id)}
                        data-testid="enquiry-toggle"
                        rightIcon={<Icon name="chevronDown" size={16} className={expanded ? "rotate-180" : undefined} />}
                      >
                        {expanded ? "Hide" : "Read"}
                        <span className="sr-only"> message from {e.name}</span>
                      </Button>
                    </td>
                  </tr>
                  {expanded ? (
                    <tr id={panelId} className="bg-canvas">
                      <td colSpan={COLUMNS.length} className="px-3 py-4">
                        <EnquiryDetail enquiry={e} onSaved={onSaved} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </DataTable>
        )}
      </ListSection>
    </div>
  );
}
