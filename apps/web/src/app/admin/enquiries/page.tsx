import type { Metadata } from "next";
import { AdminEnquiries } from "@/components/admin/ops/AdminEnquiries";

export const metadata: Metadata = { title: "Enquiries", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminEnquiries />;
}
