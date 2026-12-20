/**
 * k6 STAGED load test — 10 → 50 → 100 → 500 → 1000 VUs on login, exam submit and certificate verify
 * (PROJECT_PLAN §6, Phase 7).
 *
 * !!! NEVER run this against the free production/staging hosts (Vercel / Render / Neon free tiers):
 * !!! it would exhaust quotas, may get the account suspended, and the results would be meaningless.
 * !!! Only against a LOCAL PRODUCTION BUILD with a seeded test database.
 *
 * Until Phases 2/4/5 land these endpoints return 404 — the run then "fails" thresholds by design.
 *
 * Env:
 *   API_URL          default http://localhost:4000
 *   LOGIN_ID         seeded test student email or Reg No   (default loadtest@example.test)
 *   LOGIN_PASSWORD   seeded test student password           (default from the test seed; never a real one)
 *   ATTEMPT_ID       an in-progress attempt id for submit (optional; otherwise the submit scenario only sleeps)
 *   SESSION_COOKIE   "name=value" session cookie of the attempt's owner (needed for submit)
 *   CSRF_TOKEN       CSRF token for that session, sent as x-csrf-token (if the API requires it)
 *   CERT_NO          a valid certificate number (default VCS-2026-AAAAAA)
 *   SCENARIO         run only one of: login | submit | verify
 *
 * Note: login is rate-limited by design. Run against a build with the rate limit relaxed for the load-test IP,
 * or expect 429s (counted as failures). Record which in the phase report.
 *
 *   k6 run -e API_URL=http://localhost:4000 load/stages.js
 *   k6 run -e SCENARIO=verify load/stages.js
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter } from "k6/metrics";

const API = `${(__ENV.API_URL || "http://localhost:4000").replace(/\/$/, "")}/api/v1`;
if (/onrender\.com|vercel\.app|neon\.tech/i.test(API) && __ENV.I_KNOW_THIS_IS_NOT_PROD !== "1") {
  throw new Error(`Refusing to load-test a hosted environment (${API}). Use a local production build.`);
}

const LOGIN_ID = __ENV.LOGIN_ID || "loadtest@example.test";
const LOGIN_PASSWORD = __ENV.LOGIN_PASSWORD || "LoadTest123";
const ATTEMPT_ID = __ENV.ATTEMPT_ID || "";
const CERT_NO = __ENV.CERT_NO || "VCS-2026-AAAAAA";

const SESSION_COOKIE = __ENV.SESSION_COOKIE || "";
const CSRF_TOKEN = __ENV.CSRF_TOKEN || "";

// All VUs submit the SAME attempt. Phase 4 contract: submit is idempotent: every call returns 200 with the SAME
// result (marked once). A response whose result differs from the first one this VU saw means re-marking.
// (Per-VU check; exam-submit.k6.js additionally checks /me/results across students.)
const submitsAccepted = new Counter("submits_accepted");
const resultMismatch = new Counter("submit_result_mismatch");
let firstResult = "";

const stages = [
  { duration: "30s", target: 10 },
  { duration: "1m", target: 10 },
  { duration: "30s", target: 50 },
  { duration: "1m", target: 50 },
  { duration: "30s", target: 100 },
  { duration: "1m", target: 100 },
  { duration: "1m", target: 500 },
  { duration: "1m", target: 500 },
  { duration: "1m", target: 1000 },
  { duration: "1m", target: 1000 },
  { duration: "30s", target: 0 },
];

const all = {
  login: { executor: "ramping-vus", exec: "login", startVUs: 0, stages },
  submit: { executor: "ramping-vus", exec: "submit", startVUs: 0, stages },
  verify: { executor: "ramping-vus", exec: "verify", startVUs: 0, stages },
};
const only = __ENV.SCENARIO;
const scenarios = only ? { [only]: all[only] } : all;

export const options = {
  scenarios,
  thresholds: {
    http_req_duration: ["p(95)<500"],
    http_req_failed: ["rate<0.01"],
    "http_req_duration{scenario:login}": ["p(95)<500"],
    "http_req_duration{scenario:submit}": ["p(95)<500"],
    "http_req_duration{scenario:verify}": ["p(95)<500"],
    submit_result_mismatch: ["count==0"],
  },
};

const json = { headers: { "Content-Type": "application/json" } };

export function login() {
  const r = http.post(`${API}/auth/login`, JSON.stringify({ userId: LOGIN_ID, password: LOGIN_PASSWORD }), {
    ...json,
    tags: { name: "auth/login" },
  });
  check(r, { "login 200": (res) => res.status === 200 });
  sleep(1);
}

export function submit() {
  if (!ATTEMPT_ID) {
    sleep(1);
    return;
  }
  const headers = { "Content-Type": "application/json", Cookie: SESSION_COOKIE };
  if (CSRF_TOKEN) headers["x-csrf-token"] = CSRF_TOKEN;
  const r = http.post(`${API}/me/attempts/${ATTEMPT_ID}/submit`, JSON.stringify({ answers: [] }), { headers, tags: { name: "attempts/submit" } });
  check(r, { "submit 200": (res) => res.status === 200 });
  if (r.status === 200) {
    submitsAccepted.add(1);
    let key = "";
    try {
      const res = r.json("result");
      key = JSON.stringify([res.score, res.total, res.percent, res.grade, res.status, res.submittedAt]);
    } catch (_e) {
      key = "unparseable";
    }
    if (!firstResult) firstResult = key;
    else if (key !== firstResult) resultMismatch.add(1);
  }
  sleep(1);
}

export function verify() {
  const r = http.get(`${API}/certificates/verify/${CERT_NO}`, { tags: { name: "certificates/verify" } });
  check(r, { "verify 200": (res) => res.status === 200 });
  sleep(1);
}
