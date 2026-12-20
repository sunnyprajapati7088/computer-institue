import type { Metadata } from "next";
import { AdminJanseva } from "@/components/admin/content/AdminJanseva";

export const metadata: Metadata = { title: "Janseva services", robots: { index: false, follow: false } };

/** ADMIN only (the API answers 403 to staff, shown as "Only administrators can open this page"). */
export default function Page() {
  return <AdminJanseva />;
}
