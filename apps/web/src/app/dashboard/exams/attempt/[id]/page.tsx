import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { ExamAttemptRoute } from "./ExamAttemptRoute";

export const metadata: Metadata = { title: "Online Exam", robots: { index: false, follow: false } };

/** The id is read on the client (useParams) inside Suspense, so the portal shell still prerenders. */
export default function ExamAttemptPage() {
  return (
    <Suspense
      fallback={
        <Card padding="lg" className="space-y-4">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-12 w-full" />
        </Card>
      }
    >
      <ExamAttemptRoute />
    </Suspense>
  );
}
