import type { Metadata } from "next";
import { Suspense } from "react";
import { PrintSheetSkeleton } from "@/components/admission/AdmissionPrintView";
import { AdminAdmissionRoute } from "./AdminAdmissionRoute";

export const metadata: Metadata = { title: "Admission", robots: { index: false, follow: false } };

export default function AdminAdmissionPage() {
  return (
    <Suspense fallback={<PrintSheetSkeleton />}>
      <AdminAdmissionRoute />
    </Suspense>
  );
}
