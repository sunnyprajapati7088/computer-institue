"use client";

import { useParams } from "next/navigation";
import { AdminAdmissionDetail } from "@/components/admin/AdminAdmissionDetail";

export function AdminAdmissionRoute() {
  const { id } = useParams<{ id: string }>();
  return <AdminAdmissionDetail key={id} id={id} />;
}
