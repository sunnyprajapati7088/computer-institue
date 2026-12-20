/**
 * Facts from the shared contract (packages/shared). Importing them keeps the tests honest when content changes.
 * Requires packages/shared to be built (`npm run build:shared` at the repo root).
 */
export { COURSES, SITE, whatsappLink, telLink, API_PREFIX } from "@vc/shared";
export type { ApiError, CourseDto, MeDto } from "@vc/shared";
