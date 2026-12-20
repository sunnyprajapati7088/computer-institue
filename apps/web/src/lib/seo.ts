import { SITE, fullAddress, type CourseDto } from "@vc/shared";
import type { Metadata } from "next";

/** Public base URL (sitemap, robots, canonical, Open Graph). Set NEXT_PUBLIC_SITE_URL in production. */
export const SITE_URL = normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

/**
 * "example.org", " https://example.org/ " → "https://example.org". A value without a scheme gets https://
 * (a bare domain once broke the production build: new URL() rejects it). Unset → http://localhost:3000.
 */
export function normalizeSiteUrl(raw: string | undefined): string {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  if (!v) return "http://localhost:3000";
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

export const absoluteUrl = (path = "/") => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

/** Per-page metadata: unique title + description, canonical and Open Graph for the same path. */
export function pageMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", locale: "en_IN", siteName: SITE.name, title: `${title} | ${SITE.name}`, description, url: path },
    twitter: { card: "summary", title: `${title} | ${SITE.name}`, description },
  };
}

/** schema.org LocalBusiness for home and contact. */
export function localBusinessJsonLd() {
  const a = SITE.address;
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": `${SITE_URL}/#business`,
    name: SITE.name,
    alternateName: SITE.shortName,
    description: SITE.description,
    url: SITE_URL,
    telephone: SITE.phones.map((p) => `+91${p}`),
    address: {
      "@type": "PostalAddress",
      streetAddress: a.line1,
      addressLocality: a.town,
      addressRegion: a.state,
      addressCountry: "IN",
    },
    areaServed: `${a.town}, ${a.district}`,
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
        opens: "09:00",
        closes: "19:00",
      },
    ],
    hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress())}`,
  };
}

/** schema.org Course for a course detail page. */
export function courseJsonLd(course: CourseDto) {
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: course.name,
    alternateName: course.nameHi,
    description: course.description,
    url: absoluteUrl(`/courses/${course.slug}`),
    inLanguage: ["en", "hi"],
    provider: { "@type": "EducationalOrganization", name: SITE.educationBrand, sameAs: SITE_URL },
    offers: { "@type": "Offer", price: course.fee, priceCurrency: "INR", category: "Paid" },
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "Onsite",
      courseWorkload: `P${course.durationMonths}M`,
      location: { "@type": "Place", name: SITE.name, address: fullAddress() },
    },
    syllabusSections: course.syllabus.map((s) => ({ "@type": "Syllabus", name: s })),
  };
}

/** Google Maps link (no API key needed). */
export const mapsLink = () => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress())}`;

/** Portal / account pages: unique title, never indexed (also disallowed in robots.txt, absent from the sitemap). */
export function privatePageMetadata({ title, description }: { title: string; description: string }): Metadata {
  return { title, description, robots: { index: false, follow: false } };
}
