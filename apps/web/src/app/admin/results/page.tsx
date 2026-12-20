import type { Metadata } from "next";
import { AdminResults } from "@/components/admin/ops/AdminResults";

export const metadata: Metadata = { title: "Exam Results", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminResults />;
}
