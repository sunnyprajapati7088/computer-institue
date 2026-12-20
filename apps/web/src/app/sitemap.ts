import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";
import { getCourses } from "@/lib/server-data";

const STATIC_ROUTES: { path: string; priority: number; changeFrequency: "weekly" | "monthly" | "yearly" }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/computer-education", priority: 0.9, changeFrequency: "weekly" },
  { path: "/janseva-kendra", priority: 0.9, changeFrequency: "monthly" },
  { path: "/stamps", priority: 0.8, changeFrequency: "monthly" },
  { path: "/about", priority: 0.7, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.8, changeFrequency: "monthly" },
  { path: "/gallery", priority: 0.5, changeFrequency: "weekly" },
  { path: "/certificate-verification", priority: 0.6, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.2, changeFrequency: "yearly" },
  { path: "/terms", priority: 0.2, changeFrequency: "yearly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const courses = await getCourses();
  return [
    ...STATIC_ROUTES.map((r) => ({ url: absoluteUrl(r.path), changeFrequency: r.changeFrequency, priority: r.priority })),
    ...courses.map((c) => ({ url: absoluteUrl(`/courses/${c.slug}`), changeFrequency: "monthly" as const, priority: 0.7 })),
  ];
}
