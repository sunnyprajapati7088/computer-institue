import type { AdmissionStatus, Role } from "@vc/shared";
import type { BadgeTone } from "@/components/ui/Badge";
import type { IconName } from "@/components/ui/Icon";

/** Status label (English + Hindi), badge tone and icon. Status is always shown as text, never by colour alone. */
export const ADMISSION_STATUS_META: Record<AdmissionStatus, { label: string; labelHi: string; tone: BadgeTone; icon: IconName; help: string }> = {
  PENDING: {
    label: "Pending",
    labelHi: "विचाराधीन",
    tone: "warning",
    icon: "clock",
    help: "Your application is waiting for the institute's approval.",
  },
  APPROVED: {
    label: "Approved",
    labelHi: "स्वीकृत",
    tone: "success",
    icon: "checkCircle",
    help: "Your admission is approved. Pay the fee and keep the printed form.",
  },
  REJECTED: {
    label: "Rejected",
    labelHi: "अस्वीकृत",
    tone: "danger",
    icon: "xCircle",
    help: "This application was not approved.",
  },
  COMPLETED: {
    label: "Completed",
    labelHi: "पूर्ण",
    tone: "brand",
    icon: "award",
    help: "You have completed this course.",
  },
};

/** Statuses that block a second application for the same course (see the DB partial unique index). */
export const ACTIVE_ADMISSION_STATUSES: readonly AdmissionStatus[] = ["PENDING", "APPROVED"];

/** Staff roles use the admin area; students use the dashboard. */
export const isStaffRole = (role?: Role | string | null) => role === "ADMIN" || role === "STAFF";

/** Where a user lands after login when there is no safe ?next=. */
export const homeForRole = (role?: Role | string | null) => (isStaffRole(role) ? "/admin" : "/dashboard");

/** ISO timestamp → "18 Dec 2026" (India time, so server and browser agree). */
export function formatDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

/** "YYYY-MM-DD" (a calendar date, no time zone) → "15 Jan 2003". */
export function formatDay(ymd?: string | null): string {
  if (!ymd) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Defence in depth: the API already sends "XXXX XXXX 1234". If a full 12-digit number ever slips through,
 * mask it here so it is never printed.
 */
export function maskAadhaar(value?: string | null): string {
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  if (digits.length >= 12) return `XXXX XXXX ${digits.slice(-4)}`;
  return value;
}

export const durationText = (months: number) => `${months} ${months === 1 ? "Month" : "Months"}`;

/** Declaration the student accepts on the online form and that is printed on the A4 form. */
export const ADMISSION_DECLARATION =
  "I hereby declare that the information given in this form is true and correct to the best of my knowledge. " +
  "I agree to follow the rules and regulations of the institute and to pay the course fee as decided. " +
  "I understand that my admission is confirmed only after approval by the institute.";

export const ADMISSION_DECLARATION_HI =
  "मैं घोषणा करता/करती हूँ कि इस फॉर्म में दी गई जानकारी मेरी जानकारी के अनुसार सत्य एवं सही है। मैं संस्थान के नियमों का पालन करूँगा/करूँगी।";
