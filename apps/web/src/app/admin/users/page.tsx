import type { Metadata } from "next";
import { AdminUsers } from "@/components/admin/ops/AdminUsers";

export const metadata: Metadata = { title: "Staff Users", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminUsers />;
}
