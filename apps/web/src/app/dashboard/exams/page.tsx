import type { Metadata } from "next";
import { MyExams } from "@/components/exam/MyExams";

export const metadata: Metadata = { title: "Online Examination", robots: { index: false, follow: false } };

export default function ExamsPage() {
  return <MyExams />;
}
