"use client";

import { useParams } from "next/navigation";
import { CertificateView } from "@/components/certificates/CertificateView";

export function CertificateRoute() {
  const { id } = useParams<{ id: string }>();
  return <CertificateView key={id} id={id} />;
}
