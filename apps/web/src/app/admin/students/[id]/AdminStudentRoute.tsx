"use client";

import { useParams } from "next/navigation";
import { AdminStudentDetail } from "@/components/admin/ops/AdminStudentDetail";

export function AdminStudentRoute() {
  const { id } = useParams<{ id: string }>();
  return <AdminStudentDetail key={id} id={id} />;
}
