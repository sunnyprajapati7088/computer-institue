"use client";

import { useParams } from "next/navigation";
import { AdminQuestions } from "@/components/admin/content/AdminQuestions";

export function QuestionsRoute() {
  const { id } = useParams<{ id: string }>();
  return <AdminQuestions key={id} examId={id} />;
}
