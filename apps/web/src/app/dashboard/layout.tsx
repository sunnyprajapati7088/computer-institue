import type { Metadata } from "next";
import { PortalShell } from "@/components/portal/PortalShell";

export const metadata: Metadata = {
  title: { default: "Student Dashboard", template: "%s | Student Portal" },
  robots: { index: false, follow: false },
};

/** Student portal. Access is checked by src/proxy.ts (cookie present) and by the API on every request. */
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return <PortalShell>{children}</PortalShell>;
}
