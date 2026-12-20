import type { Metadata } from "next";
import { AdminAuditLog } from "@/components/admin/ops/AdminAuditLog";

export const metadata: Metadata = { title: "Audit Log", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminAuditLog />;
}
