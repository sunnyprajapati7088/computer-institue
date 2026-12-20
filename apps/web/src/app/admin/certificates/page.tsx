import type { Metadata } from "next";
import { AdminCertificates } from "@/components/admin/ops/AdminCertificates";

export const metadata: Metadata = { title: "Certificates", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminCertificates />;
}
