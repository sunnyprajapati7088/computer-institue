import type { Metadata } from "next";
import { AdmissionForm } from "@/components/admission/AdmissionForm";

export const metadata: Metadata = { title: "Admission Form", robots: { index: false, follow: false } };

export default function NewAdmissionPage() {
  return <AdmissionForm />;
}
