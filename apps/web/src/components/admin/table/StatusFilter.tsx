"use client";

import { Field, Select } from "@/components/ui/form";

export interface FilterOption {
  value: string;
  label: string;
}

export interface StatusFilterProps {
  value: string;
  options: readonly FilterOption[];
  /** Called as soon as another option is picked. */
  onChange: (value: string) => void;
  label?: string;
  /** Form name of the select (default "status"). */
  name?: string;
  /** Default "status-filter"; give other filters their own id (e.g. "course-filter"). */
  testId?: string;
}

/** Labelled select that filters a list immediately (no submit button). Put an "All …" option with value "ALL" first. */
export function StatusFilter({ value, options, onChange, label = "Status", name = "status", testId = "status-filter" }: StatusFilterProps) {
  return (
    <Field label={label}>
      <Select name={name} value={value} onChange={(e) => onChange(e.target.value)} options={options} data-testid={testId} />
    </Field>
  );
}

/** Builds the options of a status filter: "All" first, then each status with its label. */
export const statusOptions = <S extends string>(statuses: readonly S[], label: (s: S) => string, allLabel = "All statuses"): FilterOption[] => [
  { value: "ALL", label: allLabel },
  ...statuses.map((s) => ({ value: s, label: label(s) })),
];
