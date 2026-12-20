import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/dashboard", "/admin", "/login", "/register", "/forgot-password", "/design-system"],
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
