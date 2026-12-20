import type { Metadata } from "next";
import { Suspense } from "react";
import { PrintSheetSkeleton } from "@/components/admission/AdmissionPrintView";
import { AdmissionPrintRoute } from "./AdmissionPrintRoute";

export const metadata: Metadata = { title: "Print Admission Form", robots: { index: false, follow: false } };

/** The id is read on the client (useParams) inside Suspense, so the portal shell still prerenders. */
export default function AdmissionPrintPage() {
  return (
    <Suspense fallback={<PrintSheetSkeleton />}>
      <AdmissionPrintRoute />
    </Suspense>
  );
}
