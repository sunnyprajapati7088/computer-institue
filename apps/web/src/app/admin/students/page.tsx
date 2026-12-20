import type { Metadata } from "next";
import { AdminStudents } from "@/components/admin/ops/AdminStudents";

export const metadata: Metadata = { title: "Students", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminStudents />;
}
