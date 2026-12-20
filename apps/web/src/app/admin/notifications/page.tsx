import type { Metadata } from "next";
import { AdminNotifications } from "@/components/admin/ops/AdminNotifications";

export const metadata: Metadata = { title: "Notifications", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminNotifications />;
}
