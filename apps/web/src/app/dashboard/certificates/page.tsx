import type { Metadata } from "next";
import { MyCertificates } from "@/components/certificates/MyCertificates";

export const metadata: Metadata = { title: "My Certificates", robots: { index: false, follow: false } };

export default function CertificatesPage() {
  return <MyCertificates />;
}
