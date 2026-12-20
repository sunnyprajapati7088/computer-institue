#!/usr/bin/env node
/**
 * Same-origin link checker for the Vishal Computers web app.
 *
 *   WEB_URL=http://localhost:3000 node scripts/check-links.mjs [--max=300] [--json=links-report.json] [--strict]
 *
 * Crawls from "/" AND every Phase 1 page (SEED_PAGES: static pages + the 13 /courses/{slug} from @vc/shared),
 * following internal <a href> links (max pages configurable). Checks that every internal page, <img src>,
 * <link href> and <script src> answers 2xx/3xx, that every "#fragment" points at an element with that id
 * (or <a name>), and that /sitemap.xml and /robots.txt exist. External links are listed but not fetched.
 *
 * Portal routes that are linked from the public site but not built yet would go in the EXPECTED-MISSING allow-list
 * (a 404 there is reported as "expected missing" and does not fail the run); it is empty since Phase 5. --strict turns the allow-list off. Phase 2 routes (/login, /register, /forgot-password,
 * /dashboard) are no longer allow-listed. /dashboard/** redirects to /login when logged out (followed, 2xx).
 * Exit code: 0 = all good, 1 = failures, 2 = could not reach WEB_URL.
 */
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { parse } from "node-html-parser";

const { COURSES } = createRequire(import.meta.url)("@vc/shared");

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  }),
);
const BASE = new URL((process.env.WEB_URL ?? "http://localhost:3000").replace(/\/$/, "") + "/");
const MAX_PAGES = Number(args.max ?? 300);
const TIMEOUT_MS = 15_000;
const SKIP_SCHEMES = /^(mailto:|tel:|sms:|javascript:|data:|whatsapp:)/i;
// Never crawl into actions with side effects.
const SKIP_PATHS = [/^\/api\//, /\/logout\b/i];

/** Phase 1 public pages: always checked, even if nothing links to them. Keep in sync with e2e/support/phase1.ts. */
const SEED_PAGES = [
  "/",
  "/about",
  "/computer-education",
  "/janseva-kendra",
  "/stamps",
  "/gallery",
  "/contact",
  "/privacy",
  "/terms",
  "/certificate-verification",
  ...COURSES.map((c) => `/courses/${c.slug}`),
  // Phase 2 account pages (/dashboard redirects to /login?next=… when logged out; the redirect is followed).
  "/register",
  "/login",
  "/forgot-password",
  "/dashboard",
  // Phase 4 portal pages (redirect to /login?next=… when logged out; the redirect is followed).
  "/dashboard/exams",
  "/dashboard/results",
  // Phase 5 (redirects to /login?next=… when logged out; the redirect is followed).
  "/dashboard/certificates",
  // Phase 6 student notifications (redirects to /login?next=… when logged out). Admin pages (/admin/**) are behind
  // login and role checks: the crawler only sees their /login redirect, so they are not seeded.
  "/dashboard/notifications",
];
/** Non-HTML files that must exist. */
const REQUIRED_FILES = ["/sitemap.xml", "/robots.txt"];

/** Not-yet-built portal routes (Phase 3+). 404 here = "expected missing", not a failure (unless --strict). */
// Phase 2 routes (/login, /register, /forgot-password, /dashboard) and Phase 3 routes (/dashboard/admission…,
// /admin…) exist now: a 404 there is a real failure.
const EXPECTED_MISSING = [
  // Phase 4 exam/results routes exist from the Phase 4 merge, Phase 5 certificate routes (/dashboard/certificates…)
  // from the Phase 5 merge: a 404 there fails.
];
const STRICT = args.strict === "true";
const isExpectedMissing = (path) => !STRICT && EXPECTED_MISSING.some((re) => re.test(path));
/** @type {{url:string, from:string, status:string}[]} */
const expectedMissing = [];

/** @type {Map<string, {status:number, html?:string, ids?:Set<string>, error?:string}>} */
const fetched = new Map();
const queue = [...SEED_PAGES];
const seenPages = new Set(SEED_PAGES);
/** @type {{url:string, from:string, problem:string}[]} */
const failures = [];
const external = new Set();
/** @type {{path:string, frag:string, from:string}[]} */
const anchorChecks = [];
const assetChecks = new Map(); // path -> from

async function get(path, method = "GET") {
  const key = `${method} ${path}`;
  if (fetched.has(key)) return fetched.get(key);
  const ctrl = AbortSignal.timeout(TIMEOUT_MS);
  let result;
  try {
    const res = await fetch(new URL(path, BASE), { method, redirect: "follow", signal: ctrl, headers: { "user-agent": "vc-link-checker" } });
    result = { status: res.status, finalUrl: res.url };
    const type = res.headers.get("content-type") ?? "";
    if (method === "GET" && type.includes("text/html")) {
      result.html = await res.text();
    } else {
      await res.body?.cancel();
    }
  } catch (e) {
    result = { status: 0, error: String(e?.cause?.code ?? e?.message ?? e) };
  }
  fetched.set(key, result);
  return result;
}

function normalise(raw, fromPath) {
  if (!raw || SKIP_SCHEMES.test(raw.trim())) return null;
  let u;
  try {
    u = new URL(raw.trim(), new URL(fromPath, BASE));
  } catch {
    return { bad: raw };
  }
  if (u.origin !== BASE.origin) {
    if (/^https?:$/.test(u.protocol)) external.add(u.href);
    return null;
  }
  return { path: u.pathname + u.search, frag: decodeURIComponent(u.hash.slice(1)) };
}

function idsOf(root) {
  const ids = new Set();
  for (const el of root.querySelectorAll("[id]")) ids.add(el.getAttribute("id"));
  for (const el of root.querySelectorAll("a[name]")) ids.add(el.getAttribute("name"));
  return ids;
}

const ok = (s) => s >= 200 && s < 400;

// Reachability check first: distinguish "server down" from "broken links".
const first = await get("/");
if (first.status === 0) {
  console.error(`Cannot reach ${BASE.href}: ${first.error}. Start the web app or set WEB_URL.`);
  process.exit(2);
}

while (queue.length && seenPages.size <= MAX_PAGES) {
  const path = queue.shift();
  const res = await get(path);
  if (!ok(res.status)) {
    if (res.status === 404 && isExpectedMissing(path)) {
      expectedMissing.push({ url: path, from: fetched.get(`FROM ${path}`) ?? "(seed)", status: "HTTP 404" });
      continue;
    }
    failures.push({ url: path, from: res.from ?? "(crawl)", problem: res.error ?? `HTTP ${res.status}` });
    continue;
  }
  if (!res.html) continue;
  // Redirected off-origin? Don't parse.
  if (res.finalUrl && new URL(res.finalUrl).origin !== BASE.origin) continue;
  const root = parse(res.html);
  res.ids = idsOf(root);

  for (const a of root.querySelectorAll("a[href]")) {
    const n = normalise(a.getAttribute("href"), path);
    if (!n) continue;
    if (n.bad) {
      failures.push({ url: n.bad, from: path, problem: "unparseable href" });
      continue;
    }
    if (n.frag) anchorChecks.push({ path: n.path, frag: n.frag, from: path });
    if (SKIP_PATHS.some((re) => re.test(n.path))) continue;
    if (!seenPages.has(n.path)) {
      seenPages.add(n.path);
      if (seenPages.size > MAX_PAGES) {
        console.warn(`Stopped at ${MAX_PAGES} pages (use --max=N).`);
        break;
      }
      queue.push(n.path);
      fetched.set(`FROM ${n.path}`, path);
    }
  }
  for (const [sel, attr] of [["img[src]", "src"], ["script[src]", "src"], ["link[href]", "href"], ["source[src]", "src"]]) {
    for (const el of root.querySelectorAll(sel)) {
      const n = normalise(el.getAttribute(attr), path);
      if (n?.path && !assetChecks.has(n.path)) assetChecks.set(n.path, path);
    }
  }
}

// Pages that failed: attach "found on" info.
for (const f of failures) if (f.from === "(crawl)") f.from = fetched.get(`FROM ${f.url}`) ?? "(seed)";

for (const file of REQUIRED_FILES) {
  const r = await get(file);
  if (!ok(r.status)) failures.push({ url: file, from: "(required)", problem: r.error ?? `HTTP ${r.status}` });
}

for (const [assetPath, from] of assetChecks) {
  if (seenPages.has(assetPath)) continue;
  const r = await get(assetPath, "GET");
  if (!ok(r.status)) failures.push({ url: assetPath, from, problem: r.error ?? `asset HTTP ${r.status}` });
}

for (const { path, frag, from } of anchorChecks) {
  const r = fetched.get(`GET ${path}`) ?? (await get(path));
  if (!r.html) continue; // non-HTML or failed page (already reported)
  const ids = r.ids ?? idsOf(parse(r.html));
  if (frag && frag !== "top" && !ids.has(frag)) failures.push({ url: `${path}#${frag}`, from, problem: "broken anchor (no element with this id)" });
}

const pagesChecked = [...seenPages].filter((p) => fetched.has(`GET ${p}`)).length;
console.log(`Link check of ${BASE.origin}`);
console.log(`  pages crawled : ${pagesChecked}`);
console.log(`  assets checked: ${assetChecks.size}`);
console.log(`  anchors       : ${anchorChecks.length}`);
console.log(`  external links: ${external.size} (not fetched)`);
if (expectedMissing.length) {
  console.log(`\nEXPECTED MISSING (Phase 3+ portal routes, allow-listed; --strict to fail on them): ${expectedMissing.length}`);
  for (const m of expectedMissing) console.log(`  ~ ${m.url}  — ${m.status}  (found on ${m.from})`);
}
if (failures.length) {
  console.log(`\nFAILURES (${failures.length}):`);
  for (const f of failures) console.log(`  ✗ ${f.url}  — ${f.problem}  (found on ${f.from})`);
} else {
  console.log("\nAll internal links OK.");
}
if (args.json) {
  await writeFile(args.json === "true" ? "links-report.json" : args.json, JSON.stringify({ base: BASE.origin, pagesChecked, failures, expectedMissing, external: [...external] }, null, 2));
}
process.exit(failures.length ? 1 : 0);
