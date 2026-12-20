import { ENQUIRY_SUBJECTS, ENQUIRY_SUBJECT_CODES, type EnquirySubject } from "@vc/shared";

export type EnquirySubjectCode = (typeof ENQUIRY_SUBJECT_CODES)[EnquirySubject];

/** Link to the contact form with the subject (and optionally a service/course name) preselected. */
export function contactHref(subject: EnquirySubjectCode, service?: string): string {
  const qs = new URLSearchParams({ subject });
  if (service) qs.set("service", service);
  return `/contact?${qs.toString()}#enquiry`;
}

/** Accepts a subject code (JANSEVA), the full label, or a case-insensitive label; "" when unknown. */
export function resolveSubject(value: string | null | undefined): EnquirySubject | "" {
  if (!value) return "";
  const v = value.trim();
  const byCode = ENQUIRY_SUBJECTS.find((s) => ENQUIRY_SUBJECT_CODES[s] === v.toUpperCase());
  if (byCode) return byCode;
  return ENQUIRY_SUBJECTS.find((s) => s.toLowerCase() === v.toLowerCase()) ?? "";
}
