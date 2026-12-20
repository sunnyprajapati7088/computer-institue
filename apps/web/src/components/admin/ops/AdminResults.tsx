"use client";

import type { AdminResultRowDto, CourseDto, Paginated } from "@vc/shared";
import Link from "next/link";
import { ResultBadge } from "@/components/exam/ResultBadge";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Card } from "@/components/ui/Card";
import { formatDate } from "@/lib/admission";
import { CsvDownloadButton } from "../table/CsvDownloadButton";
import { DataTable, TD } from "../table/DataTable";
import { SearchBox } from "../table/SearchBox";
import { StatusFilter, type FilterOption } from "../table/StatusFilter";
import { listApiPath, useListParams } from "../table/useListParams";
import { useIsAdmin } from "../table/useRole";
import { RESULT_STATUS_LABEL } from "./format";
import { ListSection } from "./ListSection";
import { PageHeader } from "./PageHeader";

export const RESULTS_PAGE_SIZE = 20;
const SPEC = {
  courseSlug: { default: "ALL" },
  status: { default: "ALL", allowed: ["ALL", "SUBMITTED", "EXPIRED"], upper: true },
  passed: { default: "ALL", allowed: ["ALL", "true", "false"] },
};
const KEYS = ["courseSlug", "status", "passed"] as const;

const STATUS_OPTIONS: FilterOption[] = [
  { value: "ALL", label: "Submitted or timed out" },
  { value: "SUBMITTED", label: RESULT_STATUS_LABEL.SUBMITTED },
  { value: "EXPIRED", label: RESULT_STATUS_LABEL.EXPIRED },
];
const PASSED_OPTIONS: FilterOption[] = [
  { value: "ALL", label: "Passed or failed" },
  { value: "true", label: "Passed" },
  { value: "false", label: "Failed" },
];

/** /admin/results: finished attempts; filters course / status / passed, search, paging, ADMIN-only CSV. Rows open the admission. */
export function AdminResults() {
  const { params, update } = useListParams(SPEC);
  const isAdmin = useIsAdmin();
  const q = usePortalQuery<Paginated<AdminResultRowDto>>(params ? listApiPath("/admin/results", params, RESULTS_PAGE_SIZE, KEYS) : null);
  const courses = usePortalQuery<CourseDto[]>("/courses");

  const courseOptions: FilterOption[] = [{ value: "ALL", label: "All courses" }, ...(courses.data ?? []).map((c) => ({ value: c.slug, label: c.name }))];
  if (params && params.courseSlug !== "ALL" && !courseOptions.some((o) => o.value === params.courseSlug)) {
    courseOptions.push({ value: params.courseSlug, label: params.courseSlug });
  }
  const csvQuery = params
    ? Object.fromEntries(
        [...KEYS, "q"].map((k) => [k, params[k] && params[k] !== "ALL" ? params[k] : undefined] as const),
      )
    : undefined;

  return (
    <div className="space-y-6">
      <PageHeader title="Exam Results" titleHi="परीक्षा परिणाम">
        {isAdmin ? <CsvDownloadButton path="/admin/results/export.csv" query={csvQuery} filename="results.csv" /> : null}
      </PageHeader>
      <Card className="space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[repeat(3,minmax(0,1fr))]">
          <StatusFilter label="Course" name="courseSlug" testId="course-filter" value={params?.courseSlug ?? "ALL"} options={courseOptions} onChange={(v) => update({ courseSlug: v })} />
          <StatusFilter label="Status" value={params?.status ?? "ALL"} options={STATUS_OPTIONS} onChange={(v) => update({ status: v })} />
          <StatusFilter label="Result" name="passed" testId="passed-filter" value={params?.passed ?? "ALL"} options={PASSED_OPTIONS} onChange={(v) => update({ passed: v })} />
        </div>
        <SearchBox value={params?.q ?? ""} onSearch={(text) => update({ q: text })} hint="Name, Reg No or Admission No" />
      </Card>
      <ListSection title="Exam results" {...q} onPage={(p) => update({ page: String(p) })} emptyTitle="No results match these filters" emptyHint="Try other filters or clear the search.">
        {(items) => (
          <DataTable caption="Exam results" columns={["Student", "Admission No", "Course", "Marks", "Grade", "Result", "Status", "Finished"]}>
            {items.map((r) => (
              <tr key={r.attemptId} data-testid="result-row" data-passed={r.passed}>
                <th scope="row" className={`${TD} text-left font-normal`}>
                  <span className="block font-semibold">{r.studentName}</span>
                  <span className="block text-ink-soft tabular-nums">{r.regNo}</span>
                </th>
                <td className={`${TD} whitespace-nowrap tabular-nums`}>
                  <Link href={`/admin/admissions/${encodeURIComponent(r.admissionId)}`} className="font-semibold text-brand-700 hover:underline">
                    {r.admissionNo}
                  </Link>
                </td>
                <td className={TD}>{r.courseName}</td>
                <td className={`${TD} whitespace-nowrap tabular-nums`}>
                  {r.score}/{r.total} ({r.percent}%)
                </td>
                <td className={TD}>{r.grade}</td>
                <td className={TD}>
                  <ResultBadge passed={r.passed} />
                </td>
                <td className={TD}>{RESULT_STATUS_LABEL[r.status as "SUBMITTED" | "EXPIRED"] ?? r.status}</td>
                <td className={`${TD} whitespace-nowrap`}>{formatDate(r.submittedAt)}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </ListSection>
    </div>
  );
}
