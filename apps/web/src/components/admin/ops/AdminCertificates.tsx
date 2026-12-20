"use client";

import type { AdminCertificateRowDto, CertificateStatus, Paginated } from "@vc/shared";
import Link from "next/link";
import { CertificateStatusBadge } from "@/components/certificates/CertificateStatusBadge";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Card } from "@/components/ui/Card";
import { formatDate } from "@/lib/admission";
import { CERTIFICATE_STATUS_META } from "@/lib/certificate";
import { DataTable, TD } from "../table/DataTable";
import { SearchBox } from "../table/SearchBox";
import { StatusFilter, statusOptions } from "../table/StatusFilter";
import { listApiPath, useListParams } from "../table/useListParams";
import { ListSection } from "./ListSection";
import { PageHeader } from "./PageHeader";

export const CERTIFICATES_PAGE_SIZE = 20;
const STATUSES: readonly CertificateStatus[] = ["PENDING", "AVAILABLE", "REVOKED"];
const SPEC = { status: { default: "ALL", allowed: ["ALL", ...STATUSES], upper: true } };
const OPTIONS = statusOptions(STATUSES, (s) => CERTIFICATE_STATUS_META[s].label);

/** /admin/certificates: status filter, search, paging. Revoke / restore live on the admission page each row links to. */
export function AdminCertificates() {
  const { params, update } = useListParams(SPEC);
  const q = usePortalQuery<Paginated<AdminCertificateRowDto>>(params ? listApiPath("/admin/certificates", params, CERTIFICATES_PAGE_SIZE, ["status"]) : null);

  return (
    <div className="space-y-6">
      <PageHeader title="Certificates" titleHi="प्रमाणपत्र" />
      <Card>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[14rem_minmax(0,1fr)] md:items-start">
          <StatusFilter value={params?.status ?? "ALL"} options={OPTIONS} onChange={(v) => update({ status: v })} />
          <SearchBox value={params?.q ?? ""} onSearch={(text) => update({ q: text })} hint="Certificate No, name or Reg No" />
        </div>
      </Card>
      <ListSection title="Certificates" {...q} onPage={(p) => update({ page: String(p) })} emptyTitle="No certificates match these filters" emptyHint="Try another status or clear the search.">
        {(items) => (
          <DataTable caption="Certificates" columns={["Certificate No", "Student", "Course", "Grade", "Available from", "Status"]}>
            {items.map((c) => (
              <tr key={c.id} data-testid="certificate-row" data-status={c.status}>
                <th scope="row" className={`${TD} font-semibold whitespace-nowrap tabular-nums`}>
                  {c.admissionId ? (
                    <Link href={`/admin/admissions/${encodeURIComponent(c.admissionId)}`} className="text-brand-700 hover:underline">
                      {c.certNo}
                    </Link>
                  ) : (
                    c.certNo
                  )}
                </th>
                <td className={TD}>
                  <Link href={`/admin/students/${encodeURIComponent(c.studentId)}`} className="block font-semibold text-brand-700 hover:underline">
                    {c.studentName}
                  </Link>
                  <span className="block text-ink-soft tabular-nums">{c.regNo}</span>
                </td>
                <td className={TD}>{c.courseName}</td>
                <td className={TD}>
                  {c.grade} <span className="text-ink-soft tabular-nums">({c.marks})</span>
                </td>
                <td className={`${TD} whitespace-nowrap`}>{formatDate(c.availableAt)}</td>
                <td className={TD}>
                  <CertificateStatusBadge status={c.status} />
                  {c.status === "REVOKED" && c.revokeReason ? <span className="mt-1 block text-ink-soft">{c.revokeReason}</span> : null}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </ListSection>
    </div>
  );
}
