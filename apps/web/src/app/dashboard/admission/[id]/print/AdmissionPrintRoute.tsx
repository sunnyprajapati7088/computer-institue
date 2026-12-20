"use client";

import { useParams } from "next/navigation";
import { AdmissionPrintView } from "@/components/admission/AdmissionPrintView";

export function AdmissionPrintRoute() {
  const { id } = useParams<{ id: string }>();
  return <AdmissionPrintView key={id} id={id} />;
}
