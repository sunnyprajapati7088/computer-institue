import type { Metadata } from "next";
import { AdminDashboard } from "@/components/admin/ops/AdminDashboard";

export const metadata: Metadata = { title: "Admin Dashboard", robots: { index: false, follow: false } };

export default function AdminHome() {
  return <AdminDashboard />;
}
