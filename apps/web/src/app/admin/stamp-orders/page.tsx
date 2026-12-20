import type { Metadata } from "next";
import { AdminStampOrders } from "@/components/admin/ops/AdminStampOrders";

export const metadata: Metadata = { title: "Stamp Orders", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminStampOrders />;
}
