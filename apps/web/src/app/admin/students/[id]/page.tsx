import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { AdminStudentRoute } from "./AdminStudentRoute";

export const metadata: Metadata = { title: "Student", robots: { index: false, follow: false } };

export default function AdminStudentPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <AdminStudentRoute />
    </Suspense>
  );
}
