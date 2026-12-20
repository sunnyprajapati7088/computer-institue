import type { Metadata } from "next";
import { ProfilePanel } from "@/components/portal/ProfilePanel";

export const metadata: Metadata = { title: "My Profile", robots: { index: false, follow: false } };

export default function ProfilePage() {
  return <ProfilePanel />;
}
