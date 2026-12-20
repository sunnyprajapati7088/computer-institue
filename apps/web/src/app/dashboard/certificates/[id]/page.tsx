import type { Metadata } from "next";
import { Suspense } from "react";
import { CertificateSkeleton } from "@/components/certificates/CertificateView";
import { CertificateRoute } from "./CertificateRoute";

export const metadata: Metadata = { title: "Certificate", robots: { index: false, follow: false } };

/** The id is read on the client (useParams) inside Suspense, so the portal shell still prerenders. */
export default function CertificatePage() {
  return (
    <Suspense fallback={<CertificateSkeleton />}>
      <CertificateRoute />
    </Suspense>
  );
}
