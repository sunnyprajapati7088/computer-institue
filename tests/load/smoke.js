/**
 * k6 load SMOKE — health + courses, 10 VUs for 30 s.
 *
 * !!! NEVER run this against the free production/staging hosts (Vercel / Render / Neon free tiers).
 * !!! Only against a LOCAL PRODUCTION BUILD (`npm run build && npm run start` in apps/api) on your machine.
 *
 * Run (k6 is a separate binary, see docs/TEST_PLAN.md §Load):
 *   k6 run -e API_URL=http://localhost:4000 load/smoke.js
 *   npm run load:smoke            # uses the default API_URL
 */
import http from "k6/http";
import { check, sleep } from "k6";

const API = `${(__ENV.API_URL || "http://localhost:4000").replace(/\/$/, "")}/api/v1`;

if (/onrender\.com|vercel\.app|neon\.tech/i.test(API) && __ENV.I_KNOW_THIS_IS_NOT_PROD !== "1") {
  throw new Error(`Refusing to load-test a hosted environment (${API}). Use a local production build.`);
}

export const options = {
  vus: 10,
  duration: "30s",
  thresholds: {
    http_req_duration: ["p(95)<500"],
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.99"],
  },
};

export default function () {
  const health = http.get(`${API}/health`, { tags: { name: "health" } });
  check(health, { "health 200": (r) => r.status === 200 });

  const courses = http.get(`${API}/courses`, { tags: { name: "courses" } });
  check(courses, {
    "courses 200": (r) => r.status === 200,
    "13 courses": (r) => {
      const b = r.json();
      const items = Array.isArray(b) ? b : b && b.items;
      return Array.isArray(items) && items.length === 13;
    },
  });
  sleep(1);
}
