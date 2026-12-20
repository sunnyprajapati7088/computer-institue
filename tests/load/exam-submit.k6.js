/**
 * k6: N virtual students submit their exam AT THE SAME MOMENT (PROJECT_PLAN §5 row 4 "k6 on submit", §6).
 * Not run as part of the Playwright suite. Written before the Phase 4 code landed.
 *
 * !!! LOCAL STACK ONLY. The script refuses any API_URL whose host is not localhost / 127.0.0.1 / ::1, and refuses
 * !!! to start unless GET /health reports dbLocal: true and mailLocal: true. Never point it at Render / Vercel /
 * !!! Neon, or at the API on :4000 (it uses the production database).
 *
 * What it does
 *   setup():  for each of N students: register (multipart + tiny PNG photo) → read the code from GET /dev/outbox →
 *             verify → apply for EXAM_COURSE → QA admin approves → start the exam (201). Returns each student's
 *             cookies, CSRF token and attempt id, plus a common start time.
 *   default:  one iteration per VU (per-vu-iterations, VUs = N). Every VU sleeps until the common start time, then
 *             POSTs /me/attempts/:id/submit and immediately a DUPLICATE submit of the same attempt (double click).
 *             Both must be 200 with the identical result (contract: idempotent, marked once).
 *   teardown: per student, GET /me/results must hold exactly ONE entry for that attempt.
 *
 * Metrics / thresholds: submit p95 < 500 ms, http_req_failed < 1 %, submit_not_200 == 0, duplicate_result_mismatch == 0.
 *
 * Preconditions (LOCAL test stack of TEST_PLAN §13/§15):
 *   - test API with MAIL_DRIVER=outbox, empty Cloudinary vars, and a large RATE_LIMIT_MULTIPLIER (setup registers
 *     N students from one IP; the registration/apply per-IP limits must allow it),
 *   - QA admin seeded into the LOCAL DB (ADMIN_EMAIL / ADMIN_PASSWORD), passed as QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD,
 *   - EXAM_COURSE (default c-c) has active questions in the LOCAL DB.
 *
 * Run (k6 binary, see TEST_PLAN §9):
 *   k6 run -e API_URL=http://localhost:4001 -e N=50 -e QA_ADMIN_EMAIL=qa-admin@example.test -e QA_ADMIN_PASSWORD=… \
 *          --summary-export load/results/exam-submit.json load/exam-submit.k6.js
 * PowerShell: k6 run -e API_URL=http://localhost:4001 -e N=50 … load/exam-submit.k6.js
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE = (__ENV.API_URL || "http://localhost:4001").replace(/\/$/, "");
const HOST = BASE.replace(/^https?:\/\//, "").replace(/[:/].*$/, "").replace(/^\[|\]$/g, "").toLowerCase();
const v6 = BASE.match(/^https?:\/\/\[([^\]]+)\]/);
const host = v6 ? v6[1] : HOST;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error(`Refusing to load-test ${BASE}: exam-submit.k6.js only runs against a LOCAL stack (localhost).`);
}
const API = `${BASE}/api/v1`;
const N = Number(__ENV.N || 20);
const COURSE = __ENV.EXAM_COURSE || "c-c";
const ADMIN_EMAIL = __ENV.QA_ADMIN_EMAIL || "";
const ADMIN_PASSWORD = __ENV.QA_ADMIN_PASSWORD || "";

const submitTime = new Trend("submit_duration", true);
const notOk = new Counter("submit_not_200");
const mismatch = new Counter("duplicate_result_mismatch");

export const options = {
  setupTimeout: `${Math.max(120, N * 6)}s`,
  scenarios: { submit: { executor: "per-vu-iterations", vus: N, iterations: 1, maxDuration: "2m" } },
  thresholds: {
    submit_duration: ["p(95)<500"],
    http_req_failed: ["rate<0.01"],
    submit_not_200: ["count==0"],
    duplicate_result_mismatch: ["count==0"],
  },
};

// 1x1 PNG (same as tests/e2e/support/phase1.ts TINY_PNG).
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

function cookieValue(jar, name) {
  const c = jar.cookiesForURL(`${BASE}/`)[name];
  return c && c.length ? c[0] : "";
}

function csrf(jar) {
  const r = http.get(`${API}/auth/csrf`, { jar });
  if (r.status !== 200) throw new Error(`GET /auth/csrf → ${r.status}`);
  return r.json("csrfToken");
}

function post(jar, path, body, method = "POST") {
  const headers = { "x-csrf-token": csrf(jar), "Content-Type": "application/json" };
  return http.request(method, `${API}${path}`, JSON.stringify(body || {}), { jar, headers });
}

function rand(n) {
  let s = "";
  for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 10);
  return s;
}

function newStudent(i, adminJar) {
  const jar = new http.CookieJar();
  const email = `qa+k6-${Date.now()}-${i}-${rand(4)}@example.test`;
  const password = `QaK6-${rand(6)}-a`;
  const form = {
    fullName: `Qak6 Student ${i}`,
    fatherName: "Qa Father",
    motherName: "Qa Mother",
    dob: "2004-05-17",
    gender: "MALE",
    mobile: `9${rand(9)}`,
    email,
    address: "[QA automated test] k6 load, Seohara",
    district: "Bijnor",
    state: "Uttar Pradesh",
    pincode: "246746",
    aadhaar: `${2 + Math.floor(Math.random() * 8)}${rand(11)}`,
    aadhaarConsent: "true",
    password,
    confirmPassword: password,
    photo: http.file(Uint8Array.from(atobBytes(PNG_B64)).buffer, "photo.png", "image/png"),
  };
  let r = http.post(`${API}/auth/register`, form, { jar, headers: { "x-csrf-token": csrf(jar) } });
  if (r.status !== 201) throw new Error(`register ${i} → ${r.status} ${r.body}`);
  let code = "";
  for (let t = 0; t < 20 && !code; t++) {
    const o = http.get(`${API}/dev/outbox?to=${encodeURIComponent(email)}`);
    const m = o.status === 200 && o.json().length ? String(o.json()[0].text).match(/(?:code|otp)[^0-9]{0,60}\b(\d{6})\b/i) : null;
    if (m) code = m[1];
    else sleep(0.5);
  }
  if (!code) throw new Error(`no OTP for ${email}`);
  r = post(jar, "/auth/register/verify", { email, code });
  if (r.status !== 200) throw new Error(`verify ${i} → ${r.status}`);
  r = http.post(`${API}/me/admissions`, { courseSlug: COURSE, qualification: "[QA automated test] k6" }, { jar, headers: { "x-csrf-token": csrf(jar) } });
  if (r.status !== 201) throw new Error(`apply ${i} → ${r.status} ${r.body}`);
  const admissionId = r.json("id");
  r = post(adminJar, `/admin/admissions/${admissionId}/approve`, {});
  if (r.status !== 200) throw new Error(`approve ${i} → ${r.status}`);
  r = http.get(`${API}/me/exams`, { jar });
  const exam = (r.json() || []).find((e) => e.admissionId === admissionId);
  if (!exam || exam.state !== "AVAILABLE") throw new Error(`exam for ${COURSE} not AVAILABLE (questions in the LOCAL DB?)`);
  r = post(jar, `/me/exams/${exam.examId}/attempts`, {});
  if (r.status !== 201) throw new Error(`start ${i} → ${r.status}`);
  return { attemptId: r.json("id"), session: cookieValue(jar, "vc_session"), csrfCookie: cookieValue(jar, "vc_csrf"), csrf: csrf(jar) };
}

// k6 has no atob for binary in all versions: decode base64 by hand.
function atobBytes(b64) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const out = [];
  let buf = 0;
  let bits = 0;
  for (const ch of b64.replace(/=+$/, "")) {
    buf = (buf << 6) | chars.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return out;
}

export function setup() {
  const h = http.get(`${API}/health`);
  if (h.status !== 200 || h.json("dbLocal") !== true || h.json("mailLocal") !== true) {
    throw new Error(`Refusing: ${API}/health must report dbLocal: true and mailLocal: true (got ${h.status} ${h.body})`);
  }
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error("Set QA_ADMIN_EMAIL and QA_ADMIN_PASSWORD (admin seeded into the LOCAL DB)");
  const adminJar = new http.CookieJar();
  const login = post(adminJar, "/auth/login", { userId: ADMIN_EMAIL, password: ADMIN_PASSWORD, remember: false });
  if (login.status !== 200) throw new Error(`admin login → ${login.status}`);
  const students = [];
  for (let i = 0; i < N; i++) students.push(newStudent(i, adminJar));
  return { students, startAt: Date.now() + 5_000 };
}

function headersFor(s) {
  return {
    "Content-Type": "application/json",
    Cookie: `vc_session=${s.session}; vc_csrf=${s.csrfCookie}`,
    "x-csrf-token": s.csrf,
  };
}

const resultKey = (res) => {
  try {
    const r = res.json("result");
    return JSON.stringify([r.attemptId, r.score, r.total, r.percent, r.grade, r.passed, r.status, r.submittedAt]);
  } catch (_e) {
    return "";
  }
};

export default function (data) {
  const s = data.students[(__VU - 1) % data.students.length];
  sleep(Math.max(0, (data.startAt - Date.now()) / 1000));
  const params = { headers: headersFor(s), jar: null, tags: { name: "attempts/submit" } };
  const body = JSON.stringify({ answers: [] });
  const first = http.post(`${API}/me/attempts/${s.attemptId}/submit`, body, params);
  const second = http.post(`${API}/me/attempts/${s.attemptId}/submit`, body, params);
  for (const r of [first, second]) {
    submitTime.add(r.timings.duration);
    if (r.status !== 200) notOk.add(1);
  }
  check(first, { "submit 200": (r) => r.status === 200 });
  check(second, { "duplicate submit 200": (r) => r.status === 200 });
  if (resultKey(first) === "" || resultKey(first) !== resultKey(second)) mismatch.add(1);
}

export function teardown(data) {
  let bad = 0;
  for (const s of data.students) {
    const r = http.get(`${API}/me/results`, { headers: headersFor(s), jar: null });
    const n = r.status === 200 ? (r.json() || []).filter((x) => x.attemptId === s.attemptId).length : -1;
    if (n !== 1) bad += 1;
  }
  if (bad) throw new Error(`${bad} student(s) do not have exactly one result for their attempt (duplicate or missing grading)`);
}
