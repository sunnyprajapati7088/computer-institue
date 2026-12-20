/**
 * Playwright global setup: when ALLOW_WRITES=1, refuse to run unless every API the tests can reach
 * writes to a database on this machine.
 *
 * Why: UI tests submit forms through the web app's /api proxy, whose target is fixed when the web app is
 * BUILT (next.config rewrites), not by API_URL at start time. A web build that points at a production API
 * would silently send test data there. So check both paths:
 *   - WEB_URL/api/v1/health (what the browser's form submits actually reach), and
 *   - API_URL/api/v1/health (what the API-level tests call),
 * and require the same API process (`instance`) with a local database (`dbLocal: true`) and in-memory
 * uploads (`filesLocal: true`), so stamp-order tests never upload to the real Cloudinary account, and
 * emails kept in the API's in-memory outbox (`mailLocal: true`, MAIL_DRIVER=outbox), so account tests never
 * send a real email (registration / reset codes are read from GET /dev/outbox instead).
 */
import type { HealthDto } from "@vc/shared";
import { ALLOW_WRITES, API_PREFIX, API_URL, WEB_URL } from "./env";

export async function health(base: string): Promise<HealthDto> {
  const url = `${base}${API_PREFIX}/health`;
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`[write-guard] ${url} → HTTP ${res.status}`);
  return (await res.json()) as HealthDto;
}

export default async function writeGuard(): Promise<void> {
  if (!ALLOW_WRITES) return;
  const [viaWeb, direct] = await Promise.all([health(WEB_URL), health(API_URL)]);
  const problems: string[] = [];
  if (viaWeb.dbLocal !== true) problems.push(`the API behind ${WEB_URL}/api does not use a local database`);
  if (direct.dbLocal !== true) problems.push(`${API_URL} does not use a local database`);
  if (viaWeb.filesLocal !== true || direct.filesLocal !== true) {
    problems.push(
      "the API sends uploads to Cloudinary: start the test API with empty CLOUDINARY_CLOUD_NAME / " +
        "CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET so uploads stay in memory",
    );
  }
  if (viaWeb.mailLocal !== true || direct.mailLocal !== true) {
    problems.push(
      "the API can send real email: start the test API with MAIL_DRIVER=outbox so codes stay in its local " +
        "outbox (GET /api/v1/dev/outbox) and no email leaves this machine",
    );
  }
  if (!viaWeb.instance || viaWeb.instance !== direct.instance) {
    problems.push(
      `${WEB_URL}/api proxies to a different API process than ${API_URL} ` +
        `(the web app's proxy target is fixed at build time: rebuild it with API_URL=${API_URL})`,
    );
  }
  if (problems.length) {
    throw new Error(`[write-guard] ALLOW_WRITES=1 refused:\n  - ${problems.join("\n  - ")}`);
  }
}
