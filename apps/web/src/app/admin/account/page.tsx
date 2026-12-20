import type { Metadata } from "next";
import { AdminAccount } from "@/components/admin/ops/AdminAccount";

export const metadata: Metadata = { title: "My Account", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminAccount />;
}
