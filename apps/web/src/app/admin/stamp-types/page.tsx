import type { Metadata } from "next";
import { AdminStampTypes } from "@/components/admin/content/AdminStampTypes";

export const metadata: Metadata = { title: "Stamp types", robots: { index: false, follow: false } };

/** ADMIN only (the API answers 403 to staff, shown as "Only administrators can open this page"). */
export default function Page() {
  return <AdminStampTypes />;
}
