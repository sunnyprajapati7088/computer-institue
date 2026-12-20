import type { Metadata } from "next";
import { AdminSettings } from "@/components/admin/content/AdminSettings";

export const metadata: Metadata = { title: "Settings", robots: { index: false, follow: false } };

/** ADMIN only (the API answers 403 to staff, shown as "Only administrators can open this page"). */
export default function Page() {
  return <AdminSettings />;
}
