import type { Metadata } from "next";
import { MyNotifications } from "@/components/notifications/MyNotifications";

export const metadata: Metadata = { title: "Notifications", robots: { index: false, follow: false } };

export default function NotificationsPage() {
  return <MyNotifications />;
}
