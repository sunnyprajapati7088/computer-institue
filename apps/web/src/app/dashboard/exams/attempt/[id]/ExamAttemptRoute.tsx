"use client";

import { useParams } from "next/navigation";
import { ExamRunner } from "@/components/exam/ExamRunner";

export function ExamAttemptRoute() {
  const { id } = useParams<{ id: string }>();
  return <ExamRunner key={id} id={id} />;
}
