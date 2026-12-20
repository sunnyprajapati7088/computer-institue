import { EXAM_RULES, type CertificateDto, type CertificateStatus } from "@vc/shared";
import type { BadgeTone } from "@/components/ui/Badge";
import type { IconName } from "@/components/ui/Icon";

/*
 * Certificates (Phase 5). The server decides the status with its own clock (PENDING until availableAt,
 * then AVAILABLE; REVOKED when staff withdrew it). The client never re-computes it.
 */

/** Status label (English + Hindi), badge tone and icon. Status is always shown as text, never by colour alone. */
export const CERTIFICATE_STATUS_META: Record<CertificateStatus, { label: string; labelHi: string; tone: BadgeTone; icon: IconName }> = {
  PENDING: { label: "Pending", labelHi: "प्रतीक्षित", tone: "warning", icon: "clock" },
  AVAILABLE: { label: "Available", labelHi: "उपलब्ध", tone: "success", icon: "checkCircle" },
  REVOKED: { label: "Revoked", labelHi: "रद्द", tone: "danger", icon: "xCircle" },
};

export const certificateHref = (id: string) => `/dashboard/certificates/${encodeURIComponent(id)}`;

/** Days between the result and the certificate's release (shown in help texts). */
export const CERTIFICATE_DELAY_DAYS = EXAM_RULES.certificateDelayDays;

/** Newest AVAILABLE certificate, else the PENDING one that is released first (dashboard card). */
export function featuredCertificate(list: CertificateDto[]): CertificateDto | undefined {
  const available = list
    .filter((c) => c.status === "AVAILABLE")
    .sort((a, b) => Date.parse(b.availableAt) - Date.parse(a.availableAt))[0];
  if (available) return available;
  return list.filter((c) => c.status === "PENDING").sort((a, b) => Date.parse(a.availableAt) - Date.parse(b.availableAt))[0];
}

/** Seconds → "about 12 minutes" / "about 1 minute" / "a few seconds". */
export function waitText(sec?: number): string {
  if (!sec || sec <= 0) return "";
  if (sec < 60) return "a few seconds";
  const m = Math.ceil(sec / 60);
  return `about ${m} ${m === 1 ? "minute" : "minutes"}`;
}

/** Safe file name for the downloaded PDF: "<certNo>.pdf". */
export const pdfFileName = (certNo: string) => `${certNo.replace(/[^A-Za-z0-9._-]/g, "_") || "certificate"}.pdf`;
