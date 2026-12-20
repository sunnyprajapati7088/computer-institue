import type { Metadata } from "next";
import { MyResults } from "@/components/exam/MyResults";

export const metadata: Metadata = { title: "Examination Results", robots: { index: false, follow: false } };

export default function ResultsPage() {
  return <MyResults />;
}
