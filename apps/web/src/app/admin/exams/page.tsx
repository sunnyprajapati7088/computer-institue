import type { Metadata } from "next";
import { AdminExams } from "@/components/admin/content/AdminExams";

export const metadata: Metadata = { title: "Exams", robots: { index: false, follow: false } };

/** ADMIN only (the API answers 403 to staff, shown as "Only administrators can open this page"). */
export default function Page() {
  return <AdminExams />;
}
