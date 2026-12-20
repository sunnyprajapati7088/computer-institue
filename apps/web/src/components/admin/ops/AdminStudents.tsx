"use client";

import type { AdminStudentRowDto, Paginated } from "@vc/shared";
import Link from "next/link";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { formatDate } from "@/lib/admission";
import { formatPhone } from "@/lib/phone";
import { CsvDownloadButton } from "../table/CsvDownloadButton";
import { DataTable, TD } from "../table/DataTable";
import { SearchBox } from "../table/SearchBox";
import { listApiPath, useListParams } from "../table/useListParams";
import { useIsAdmin } from "../table/useRole";
import { ListSection } from "./ListSection";
import { PageHeader } from "./PageHeader";

export const STUDENTS_PAGE_SIZE = 20;
const SPEC = {};

export function LockedBadge({ locked }: { locked: boolean }) {
  return locked ? (
    <Badge tone="danger" data-testid="locked-badge">
      <Icon name="lock" size={12} />
      Locked
    </Badge>
  ) : (
    <Badge tone="success">
      <Icon name="checkCircle" size={12} />
      Active
    </Badge>
  );
}

/** /admin/students: search (name, Reg No, email, mobile), paging, locked badge, ADMIN-only CSV. */
export function AdminStudents() {
  const { params, update } = useListParams(SPEC);
  const isAdmin = useIsAdmin();
  const q = usePortalQuery<Paginated<AdminStudentRowDto>>(params ? listApiPath("/admin/students", params, STUDENTS_PAGE_SIZE, []) : null);

  return (
    <div className="space-y-6">
      <PageHeader title="Students" titleHi="छात्र">
        {isAdmin ? <CsvDownloadButton path="/admin/students/export.csv" query={{ q: params?.q }} filename="students.csv" /> : null}
      </PageHeader>
      <Card>
        <SearchBox value={params?.q ?? ""} onSearch={(text) => update({ q: text })} hint="Name, Reg No, email or mobile" />
      </Card>
      <ListSection
        title="Students"
        {...q}
        onPage={(p) => update({ page: String(p) })}
        emptyTitle="No students found"
        emptyHint={params?.q ? "Try another search." : "Verified students appear here after they register."}
      >
        {(items) => (
          <DataTable caption="Students" columns={["Reg No", "Name", "Contact", "District", "Registered", "Admissions", "Account"]}>
            {items.map((s) => (
              <tr key={s.id} data-testid="student-row" data-locked={s.locked}>
                <th scope="row" className={`${TD} font-semibold whitespace-nowrap tabular-nums`}>
                  <Link href={`/admin/students/${encodeURIComponent(s.id)}`} className="text-brand-700 hover:underline">
                    {s.regNo}
                  </Link>
                </th>
                <td className={TD}>{s.fullName}</td>
                <td className={TD}>
                  <span className="block break-all">{s.email}</span>
                  <span className="block whitespace-nowrap text-ink-soft tabular-nums">{formatPhone(s.mobile)}</span>
                </td>
                <td className={TD}>{s.district}</td>
                <td className={`${TD} whitespace-nowrap`}>{formatDate(s.createdAt)}</td>
                <td className={`${TD} tabular-nums`}>{s.admissions}</td>
                <td className={TD}>
                  <LockedBadge locked={s.locked} />
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </ListSection>
    </div>
  );
}
