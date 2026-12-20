import type { Metadata } from "next";
import { AdminGallery } from "@/components/admin/content/AdminGallery";

export const metadata: Metadata = { title: "Gallery", robots: { index: false, follow: false } };

/** ADMIN only (the API answers 403 to staff, shown as "Only administrators can open this page"). */
export default function Page() {
  return <AdminGallery />;
}
