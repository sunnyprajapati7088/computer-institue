import type { Metadata } from "next";
import { MyAdmissions } from "@/components/admission/MyAdmissions";

export const metadata: Metadata = { title: "My Admission", robots: { index: false, follow: false } };

export default function MyAdmissionPage() {
  return <MyAdmissions />;
}
