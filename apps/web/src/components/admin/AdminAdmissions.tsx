"use client";

import { ADMISSION_STATUSES, type AdminAdmissionRowDto, type AdmissionDto, type AdmissionStatus, type Paginated } from "@vc/shared";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AdmissionStatusBadge } from "@/components/admission/AdmissionStatusBadge";
import { PortalError } from "@/components/portal/PortalError";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { ADMISSION_STATUS_META, formatDate } from "@/lib/admission";
import { NoAccess } from "./NoAccess";
import { ReviewDialog, type ReviewMode, type ReviewTarget } from "./ReviewDialog";

export const ADMIN_PAGE_SIZE = 20;
const ALL = "ALL";
type StatusFilter = AdmissionStatus | typeof ALL;

const STATUS_OPTIONS = [
  ...ADMISSION_STATUSES.map((s) => ({ value: s, label: ADMISSION_STATUS_META[s].label })),
  { value: ALL, label: "All statuses" },
];

interface Filters {
  status: StatusFilter;
  q: string;
  page: number;
}

function readFilters(): Filters {
  const p = new URLSearchParams(window.location.search);
  const raw = p.get("status")?.toUpperCase();
  const status: StatusFilter = raw === ALL || (ADMISSION_STATUSES as readonly string[]).includes(raw ?? "") ? (raw as StatusFilter) : "PENDING";
  const page = Math.max(1, Math.floor(Number(p.get("page")) || 1));
  return { status, q: (p.get("q") ?? "").slice(0, 80), page };
}

function apiPath(f: Filters): string {
  const qs = new URLSearchParams();
  if (f.status !== ALL) qs.set("status", f.status);
  if (f.q.trim()) qs.set("q", f.q.trim());
  qs.set("page", String(f.page));
  qs.set("limit", String(ADMIN_PAGE_SIZE));
  return `/admin/admissions?${qs}`;
}

/** Keeps the filters in the address bar (shareable, and Back from a detail page restores them). */
function writeUrl(f: Filters) {
  const qs = new URLSearchParams();
  if (f.status !== "PENDING") qs.set("status", f.status);
  if (f.q.trim()) qs.set("q", f.q.trim());
  if (f.page > 1) qs.set("page", String(f.page));
  const s = qs.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${s ? `?${s}` : ""}`);
}

const CELL = "block px-0 py-1 md:table-cell md:px-3 md:py-3 md:align-top";
/** On phones each row becomes a card and every cell shows its column name. */
const LABELLED = "before:mr-2 before:font-semibold before:text-ink-soft before:content-[attr(data-label)] md:before:content-none";

/** /admin/admissions: filter by status (default Pending), search, paginate, approve / reject. */
export function AdminAdmissions() {
  const [filters, setFilters] = useState<Filters | null>(null);
  const [qInput, setQInput] = useState("");
  const [review, setReview] = useState<{ mode: ReviewMode; target: ReviewTarget } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  const { data, error, errorStatus, loading, reload, setData } = usePortalQuery<Paginated<AdminAdmissionRowDto>>(filters ? apiPath(filters) : null);

  useEffect(() => {
    const f = readFilters();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after mount
    setFilters(f);
    setQInput(f.q);
  }, []);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  function update(next: Partial<Filters>) {
    if (!filters) return;
    const f = { ...filters, ...next };
    setFilters(f);
    setNotice(null);
    writeUrl(f);
  }

  function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    update({ q: qInput.trim(), page: 1 });
  }

  function onDecided(updated: AdmissionDto) {
    if (data) setData({ ...data, items: data.items.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)) });
    const verb = updated.status === "APPROVED" ? "approved" : updated.status === "REJECTED" ? "rejected" : "updated";
    setReview(null);
    setNotice(`Admission ${updated.admissionNo} has been ${verb}.`);
  }

  if (errorStatus === 403) return <NoAccess />;

  const total = data?.total ?? 0;
  const page = data?.page ?? filters?.page ?? 1;
  const limit = data?.limit ?? ADMIN_PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">Admissions</h1>
        <p lang="hi" className="text-ink-soft">
          प्रवेश आवेदन
        </p>
      </div>

      <Card>
        <form role="search" aria-label="Filter admissions" onSubmit={onSearch} className="grid gap-4 md:grid-cols-[12rem_minmax(0,1fr)_auto] md:items-end">
          <Field label="Status">
            <Select
              name="status"
              value={filters?.status ?? "PENDING"}
              onChange={(e) => update({ status: e.target.value as StatusFilter, page: 1 })}
              options={STATUS_OPTIONS}
            />
          </Field>
          <Field label="Search" hint="Admission No, Reg No, name or email">
            <Input name="q" type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} maxLength={80} autoComplete="off" />
          </Field>
          <div className="flex gap-2 md:mb-[1.85rem]">
            <Button type="submit" leftIcon={<Icon name="search" size={16} />}>
              Search
            </Button>
            {filters?.q ? (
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

      {notice ? (
        <div ref={noticeRef} tabIndex={-1} className="focus:outline-none">
          <Alert tone="success">{notice}</Alert>
        </div>
      ) : null}

      {error ? (
        <PortalError message={error} onRetry={reload} />
      ) : (
        <section aria-labelledby="admissions-results" aria-busy={loading || undefined}>
          <h2 id="admissions-results" className="sr-only">
            Results
          </h2>
          <p className="mb-3 text-sm text-ink-soft" aria-live="polite">
            {data ? (total === 0 ? "No admissions found." : `Showing ${from}–${to} of ${total}`) : "Loading admissions…"}
          </p>

          {!data ? (
            <Card className="space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <Skeleton key={n} className="h-10 w-full" />
              ))}
            </Card>
          ) : data.items.length === 0 ? (
            <Card padding="lg" className="text-center" data-testid="admin-empty">
              <Icon name="clipboard" size={36} className="mx-auto text-brand-700" />
              <p className="mt-2 font-heading font-semibold text-navy-900">No admissions match these filters</p>
              <p className="text-sm text-ink-soft">Try another status or clear the search.</p>
            </Card>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
              <table role="table" className="block w-full text-left md:table">
                <caption className="sr-only">Admission applications</caption>
                <thead role="rowgroup" className="hidden bg-muted text-sm text-navy-900 md:table-header-group">
                  <tr role="row">
                    <th role="columnheader" scope="col" className="px-3 py-2 font-semibold">Admission No</th>
                    <th role="columnheader" scope="col" className="px-3 py-2 font-semibold">Student</th>
                    <th role="columnheader" scope="col" className="px-3 py-2 font-semibold">Course</th>
                    <th role="columnheader" scope="col" className="px-3 py-2 font-semibold">Applied</th>
                    <th role="columnheader" scope="col" className="px-3 py-2 font-semibold">Status</th>
                    <th role="columnheader" scope="col" className="px-3 py-2 font-semibold">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="block divide-y divide-border md:table-row-group">
                  {data.items.map((r) => {
                    const target: ReviewTarget = { id: r.id, admissionNo: r.admissionNo, studentName: r.studentName, courseName: r.courseName };
                    return (
                      <tr key={r.id} role="row" className="block p-4 md:table-row md:p-0" data-testid="admin-row">
                        <td role="cell" className={`${CELL} font-semibold tabular-nums`}>
                          <Link href={`/admin/admissions/${encodeURIComponent(r.id)}`} className="text-brand-700 hover:underline">
                            {r.admissionNo}
                          </Link>
                        </td>
                        <td role="cell" className={CELL}>
                          <span className="block font-semibold text-ink">{r.studentName}</span>
                          <span className="block text-sm text-ink-soft tabular-nums">{r.regNo}</span>
                          <span className="block text-sm break-all text-ink-soft">{r.email}</span>
                        </td>
                        <td role="cell" className={`${CELL} ${LABELLED}`} data-label="Course:">
                          {r.courseName}
                        </td>
                        <td role="cell" className={`${CELL} ${LABELLED} text-sm whitespace-nowrap`} data-label="Applied:">
                          {formatDate(r.createdAt)}
                        </td>
                        <td role="cell" className={CELL}>
                          <AdmissionStatusBadge status={r.status} />
                          {r.status === "REJECTED" && r.remarks ? <span className="mt-1 block text-sm text-ink-soft">{r.remarks}</span> : null}
                        </td>
                        <td role="cell" className={`${CELL} pt-3 md:pt-3`}>
                          <div className="flex flex-wrap gap-2 md:justify-end">
                            <Button href={`/admin/admissions/${encodeURIComponent(r.id)}`} variant="outline" size="sm" aria-label={`View ${r.admissionNo}`}>
                              View
                            </Button>
                            {r.status === "PENDING" ? (
                              <>
                                <Button
                                  variant="success"
                                  size="sm"
                                  aria-label={`Approve ${r.admissionNo}`}
                                  onClick={() => setReview({ mode: "approve", target })}
                                >
                                  Approve
                                </Button>
                                <Button
                                  variant="danger"
                                  size="sm"
                                  aria-label={`Reject ${r.admissionNo}`}
                                  onClick={() => setReview({ mode: "reject", target })}
                                >
                                  Reject
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {data && total > limit ? (
            <nav aria-label="Pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => update({ page: page - 1 })} leftIcon={<Icon name="chevronLeft" size={16} />}>
                Previous
              </Button>
              <p className="text-sm text-ink-soft" aria-current="page">
                Page {page} of {pages}
              </p>
              <Button variant="outline" size="sm" disabled={page >= pages || loading} onClick={() => update({ page: page + 1 })} rightIcon={<Icon name="chevronRight" size={16} />}>
                Next
              </Button>
            </nav>
          ) : null}
        </section>
      )}

      {review ? (
        <ReviewDialog
          mode={review.mode}
          target={review.target}
          onClose={() => setReview(null)}
          onDone={onDecided}
          onConflict={reload}
        />
      ) : null}
    </div>
  );
}
