/**
 * k6: public certificate verification under load (GET /api/v1/certificates/verify/:certNo, PROJECT_PLAN §6).
 * Not run as part of the Playwright suite. Written before the Phase 5 code landed; NOT run yet.
 *
 * !!! LOCAL STACK ONLY. Refuses any API_URL whose host is not localhost / 127.0.0.1 / ::1, and refuses to start
 * !!! unless GET /health reports dbLocal: true. Never point it at Render / Vercel / Neon, or at the API on :4000.
 *
 * What it does: VUS virtual users for DURATION each GET verify for
 *   - CERT_NO (optional, a released certificate on the LOCAL DB: expects status VALID or REVOKED), and
 *   - well-formed unknown ids (expects 200 { status: "NOT_FOUND" }).
 * The endpoint is limited to 30 lookups/minute per IP × RATE_LIMIT_MULTIPLIER; every request comes from one IP,
 * so start the test API with a large RATE_LIMIT_MULTIPLIER (e.g. 1000) or the run measures the limiter (429s are
 * counted separately in `verify_rate_limited`, not as failures).
 *
 * Thresholds: verify p95 < 300 ms, verify_bad_response == 0 (anything but 200 with a valid body, or 429).
 *
 * Run (k6 binary, TEST_PLAN §9 / §16):
 *   k6 run -e API_URL=http://localhost:4001 -e VUS=20 -e DURATION=30s [-e CERT_NO=VCS-2026-XXXXXX] load/verify.k6.js
 */
import http from "k6/http";
import { check } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE = (__ENV.API_URL || "http://localhost:4001").replace(/\/$/, "");
const v6 = BASE.match(/^https?:\/\/\[([^\]]+)\]/);
const host = v6 ? v6[1] : BASE.replace(/^https?:\/\//, "").replace(/[:/].*$/, "").toLowerCase();
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error(`Refusing to load-test ${BASE}: verify.k6.js only runs against a LOCAL stack (localhost).`);
}
const API = `${BASE}/api/v1`;
const CERT_NO = (__ENV.CERT_NO || "").trim().toUpperCase();
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

const verifyTime = new Trend("verify_duration", true);
const bad = new Counter("verify_bad_response");
const limited = new Counter("verify_rate_limited");

export const options = {
  scenarios: {
    verify: { executor: "constant-vus", vus: Number(__ENV.VUS || 20), duration: __ENV.DURATION || "30s" },
  },
  thresholds: {
    verify_duration: ["p(95)<300"],
    verify_bad_response: ["count==0"],
  },
};

export function setup() {
  const h = http.get(`${API}/health`);
  if (h.status !== 200 || h.json("dbLocal") !== true) {
    throw new Error(`Refusing: ${API}/health must report dbLocal: true (got ${h.status} ${h.body})`);
  }
}

function unknownId() {
  let s = "";
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return `VCS-2000-${s}`; // year 2000: never issued
}

export default function () {
  const known = CERT_NO && Math.random() < 0.5;
  const id = known ? CERT_NO : unknownId();
  const r = http.get(`${API}/certificates/verify/${encodeURIComponent(id)}`, { tags: { name: "verify" } });
  if (r.status === 429) {
    limited.add(1);
    return;
  }
  verifyTime.add(r.timings.duration);
  let body = null;
  try {
    body = r.json();
  } catch (e) {
    body = null;
  }
  const ok = check(r, {
    "200": (x) => x.status === 200,
    "expected status": () =>
      !!body && (known ? body.status === "VALID" || body.status === "REVOKED" : body.status === "NOT_FOUND"),
    "VALID has only public fields": () =>
      !body || body.status !== "VALID" || Object.keys(body).sort().join(",") === "certNo,courseName,grade,issuedOn,status,studentName",
  });
  if (!ok) bad.add(1);
}
