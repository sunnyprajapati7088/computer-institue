import type { Metadata } from "next";
import { AdminAdmissions } from "@/components/admin/AdminAdmissions";

export const metadata: Metadata = { title: "Admissions", robots: { index: false, follow: false } };

export default function AdminAdmissionsPage() {
  return <AdminAdmissions />;
}
