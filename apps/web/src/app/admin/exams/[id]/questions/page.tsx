import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { QuestionsRoute } from "./QuestionsRoute";

export const metadata: Metadata = { title: "Exam questions", robots: { index: false, follow: false } };

/** ADMIN only (the API answers 403 to staff). */
export default function AdminExamQuestionsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <QuestionsRoute />
    </Suspense>
  );
}
