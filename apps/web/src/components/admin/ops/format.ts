import type { EnquiryStatus, StampOrderStatus } from "@vc/shared";
import type { BadgeTone } from "@/components/ui/Badge";
import type { IconName } from "@/components/ui/Icon";

/** ISO → "18 Dec 2026, 3:05 pm" in India time. */
export function formatDateTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

export const formatRupees = (n?: number | null) => (n === undefined || n === null ? "" : `₹${n.toLocaleString("en-IN")}`);

export interface StatusMeta {
  label: string;
  tone: BadgeTone;
  icon: IconName;
}

export const ENQUIRY_STATUS_META: Record<EnquiryStatus, StatusMeta> = {
  NEW: { label: "New", tone: "warning", icon: "mail" },
  CONTACTED: { label: "Contacted", tone: "brand", icon: "phone" },
  CLOSED: { label: "Closed", tone: "neutral", icon: "checkCircle" },
};

export const STAMP_ORDER_STATUS_META: Record<StampOrderStatus, StatusMeta & { action: string }> = {
  NEW: { label: "New", tone: "warning", icon: "clock", action: "Mark new" },
  CONFIRMED: { label: "Confirmed", tone: "brand", icon: "checkCircle", action: "Confirm order" },
  READY: { label: "Ready", tone: "accent", icon: "stamp", action: "Mark ready" },
  DELIVERED: { label: "Delivered", tone: "success", icon: "checkCircle", action: "Mark delivered" },
  CANCELLED: { label: "Cancelled", tone: "danger", icon: "xCircle", action: "Cancel order" },
};

/** Visible text never depends on colour: icon + label. */
export const RESULT_STATUS_LABEL: Record<"SUBMITTED" | "EXPIRED", string> = { SUBMITTED: "Submitted", EXPIRED: "Time ran out" };
