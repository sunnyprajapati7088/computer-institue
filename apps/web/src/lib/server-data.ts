import {
  API_PREFIX,
  COURSES,
  JANSEVA_GROUPS,
  STAMP_TYPES,
  type CourseDto,
  type GalleryImageDto,
  type JansevaServiceDto,
  type PublicSettingsDto,
  type StampTypeDto,
} from "@vc/shared";
import { cacheLife, cacheTag } from "next/cache";
import { contactFromSettings, type ContactInfo } from "./contact";

/**
 * Server-side data for the public pages (Server Components only).
 *
 * - Calls the API directly at API_URL (the /api rewrite only exists for the browser).
 * - Every getter is `'use cache'` with cacheLife("minutes") (revalidate every 60 s), so pages are
 *   prerendered at build time and refreshed in the background while visitors get the cached copy.
 * - Never throws for an unreachable API (Render free tier sleeps; build may run while it is down):
 *   lists fall back to the seed data mirrored in @vc/shared, gallery/settings to empty values.
 *   The fallback is cached for the same 60 s, then the next visit tries the API again.
 */

const API_URL = (process.env.API_URL ?? "http://localhost:4000").replace(/\/+$/, "");

/** Short timeout: a sleeping API must not stall the build or a page render; fallback data is fine. */
const SERVER_TIMEOUT_MS = 8000;

/** Cache tags, so a future admin action can call revalidateTag() for instant updates. */
export const DATA_TAGS = {
  courses: "courses",
  janseva: "janseva-services",
  stamps: "stamp-types",
  gallery: "gallery",
  settings: "settings",
} as const;

type Fetched<T> = { ok: true; data: T } | { ok: false; status: number };

async function fetchApi<T>(path: string): Promise<Fetched<T>> {
  try {
    const res = await fetch(`${API_URL}${API_PREFIX}${path}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(SERVER_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0 };
  }
}

/* ---------- fallbacks from @vc/shared ---------- */

const FALLBACK_COURSES: CourseDto[] = COURSES.map((c) => ({ ...c, syllabus: [...c.syllabus] }));

const FALLBACK_JANSEVA: JansevaServiceDto[] = JANSEVA_GROUPS.flatMap((g) =>
  g.services.map((s) => ({ ...s, group: g.key, groupName: g.name, groupNameHi: g.nameHi })),
);

const FALLBACK_STAMPS: StampTypeDto[] = STAMP_TYPES.map((s, i) => ({ id: `seed-${i + 1}`, ...s }));

/* ---------- getters ---------- */

export async function getCourses(): Promise<CourseDto[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(DATA_TAGS.courses);
  const r = await fetchApi<CourseDto[]>("/courses");
  return r.ok && Array.isArray(r.data) && r.data.length > 0 ? r.data : FALLBACK_COURSES;
}

/** null = the course does not exist (404 from the API, or unknown slug while the API is down). */
export async function getCourse(slug: string): Promise<CourseDto | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(DATA_TAGS.courses);
  const r = await fetchApi<CourseDto>(`/courses/${encodeURIComponent(slug)}`);
  if (r.ok) return r.data;
  if (r.status === 404) return null;
  return FALLBACK_COURSES.find((c) => c.slug === slug) ?? null;
}

export async function getJansevaServices(): Promise<JansevaServiceDto[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(DATA_TAGS.janseva);
  const r = await fetchApi<JansevaServiceDto[]>("/janseva-services");
  return r.ok && Array.isArray(r.data) && r.data.length > 0 ? r.data : FALLBACK_JANSEVA;
}

export async function getStampTypes(): Promise<StampTypeDto[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(DATA_TAGS.stamps);
  const r = await fetchApi<StampTypeDto[]>("/stamp-types");
  return r.ok && Array.isArray(r.data) && r.data.length > 0 ? r.data : FALLBACK_STAMPS;
}

/** `ok: false` means the API could not be reached (the page shows the empty state either way). */
export async function getGallery(): Promise<{ ok: boolean; images: GalleryImageDto[] }> {
  "use cache";
  cacheLife("minutes");
  cacheTag(DATA_TAGS.gallery);
  const r = await fetchApi<GalleryImageDto[]>("/gallery");
  return r.ok && Array.isArray(r.data) ? { ok: true, images: r.data } : { ok: false, images: [] };
}

export async function getPublicSettings(): Promise<PublicSettingsDto> {
  "use cache";
  cacheLife("minutes");
  cacheTag(DATA_TAGS.settings);
  const r = await fetchApi<PublicSettingsDto>("/settings/public");
  return r.ok && r.data && typeof r.data === "object" ? r.data : {};
}

/**
 * Contact details for the public site (top bar, footer, WhatsApp button, contact page): the admin's
 * settings from GET /settings/public, with @vc/shared SITE for anything missing or while the API is down.
 */
export async function getContactInfo(): Promise<ContactInfo> {
  return contactFromSettings(await getPublicSettings());
}

/** Groups Janseva services by `group`, keeping API order. */
export function groupJanseva(services: JansevaServiceDto[]) {
  const groups = new Map<string, { key: string; name: string; nameHi: string; services: JansevaServiceDto[] }>();
  for (const s of services) {
    const g = groups.get(s.group) ?? { key: s.group, name: s.groupName, nameHi: s.groupNameHi, services: [] };
    g.services.push(s);
    groups.set(s.group, g);
  }
  return [...groups.values()];
}
