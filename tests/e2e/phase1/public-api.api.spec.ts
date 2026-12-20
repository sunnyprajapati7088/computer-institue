import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  CSRF_COOKIE,
  ENQUIRY_SUBJECTS,
  JANSEVA_GROUPS,
  STAMP_ORDER_IMAGE_FIELD,
  STAMP_TYPES,
  type ApiError,
  type CertificateVerifyDto,
  type GalleryImageDto,
} from "@vc/shared";
import { ALLOW_WRITES, WEB_URL, WRITES_SKIP_REASON, api } from "../support/env";
import {
  FAKE_EXE,
  FAKE_HTML,
  ORDER_NO_RE,
  QA_TAG,
  TINY_PNG,
  UNKNOWN_CERT_NO,
  csrfHeaders,
  oversizePng,
} from "../support/phase1";

/**
 * Phase 1 public API contract (PROJECT_PLAN §3.3, packages/shared/src/api.ts + schemas/public.ts).
 * Runs on the desktop-chrome project only (see playwright.config.ts: *.api.spec.ts ignored on mobile).
 * GET tests are read-only. Every POST is in a describe gated by ALLOW_WRITES=1.
 */

const expectError = async (res: Awaited<ReturnType<APIRequestContext["get"]>>, status: number, code: string) => {
  expect(res.status(), await res.text()).toBe(status);
  const body = (await res.json()) as ApiError;
  expect(body.error.code).toBe(code);
  expect(typeof body.error.message).toBe("string");
  expect(JSON.stringify(body)).not.toMatch(/at \w+ \(|node_modules|\.ts:\d+/); // no stack traces
  return body;
};

const validEnquiry = () => ({
  name: "QA Tester",
  phone: "9876543210",
  email: "qa@example.test",
  subject: ENQUIRY_SUBJECTS[3],
  message: `${QA_TAG} Please ignore: automated enquiry from the Playwright API suite.`,
});

const validStampFields = () => ({
  customerName: "QA Tester",
  mobile: "9876543210",
  email: "qa@example.test",
  stampType: STAMP_TYPES[0].name,
  size: STAMP_TYPES[0].size,
  quantity: "1",
  requiredText: `${QA_TAG} VISHAL COMPUTERS`,
  address: `${QA_TAG} Seohara, Bijnor`,
});

test.describe("Public API: reads @phase1 @api", () => {
  test("GET /gallery → 200 array of {id, url, caption}", async ({ request }) => {
    const res = await request.get(api("/gallery"));
    expect(res.status()).toBe(200);
    const body = (await res.json()) as GalleryImageDto[];
    expect(Array.isArray(body)).toBe(true);
    for (const g of body) {
      expect(typeof g.id).toBe("string");
      expect(g.url).toMatch(/^(https?:\/\/|\/)/);
      expect(typeof g.caption).toBe("string");
    }
  });

  test("GET /settings/public → 200 object of strings, nothing secret", async ({ request }) => {
    const res = await request.get(api("/settings/public"));
    expect(res.status()).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body && typeof body === "object" && !Array.isArray(body)).toBe(true);
    for (const [k, v] of Object.entries(body)) {
      expect(typeof v, `settings.${k}`).toBe("string");
      expect(k, "secret-looking key exposed").not.toMatch(/secret|password|passwd|token|api_?key|smtp|private/i);
    }
  });

  test("GET /stamp-types → the 10 seeded stamp types", async ({ request }) => {
    const res = await request.get(api("/stamp-types"));
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { name: string; size: string; price: number; id: string }[];
    expect(body.map((s) => s.name).sort()).toEqual(STAMP_TYPES.map((s) => s.name).sort());
    for (const s of body) {
      expect(typeof s.id).toBe("string");
      expect(s.price).toBeGreaterThanOrEqual(300);
      expect(s.price).toBeLessThanOrEqual(500);
    }
  });

  test("GET /janseva-services → every seeded service in 5 groups", async ({ request }) => {
    const res = await request.get(api("/janseva-services"));
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { slug: string; group: string }[];
    expect(new Set(body.map((s) => s.group)).size).toBe(5);
    expect(body.map((s) => s.slug).sort()).toEqual(JANSEVA_GROUPS.flatMap((g) => g.services.map((s) => s.slug)).sort());
  });

  test("GET /certificates/verify/<unknown valid id> → 200 {status: NOT_FOUND}", async ({ request }) => {
    for (const id of [UNKNOWN_CERT_NO, UNKNOWN_CERT_NO.toLowerCase()]) {
      const res = await request.get(api(`/certificates/verify/${id}`));
      expect(res.status(), id).toBe(200);
      expect((await res.json()) as CertificateVerifyDto).toEqual({ status: "NOT_FOUND" });
    }
  });

  test("GET /certificates/verify/<bad format> → 422 VALIDATION_FAILED, never 500", async ({ request }) => {
    for (const bad of ["abc", "VCS-2026-12345", "VCS-2026-IIIIII", "' OR 1=1--", "VCS-2026-ZZZZZZ%20OR%201=1"]) {
      const res = await request.get(api(`/certificates/verify/${encodeURIComponent(bad)}`));
      await expectError(res, 422, "VALIDATION_FAILED");
    }
  });

  test("same-origin proxy: GET WEB_URL/api/v1/settings/public works", async ({ request }) => {
    const res = await request.get(`${WEB_URL}/api/v1/settings/public`);
    expect(res.status()).toBe(200);
  });

  test("GET /auth/csrf sets the vc_csrf cookie and returns the same token", async ({ request }) => {
    const res = await request.get(api("/auth/csrf"));
    expect(res.status()).toBe(200);
    const { csrfToken } = (await res.json()) as { csrfToken: string };
    expect(csrfToken.length).toBeGreaterThanOrEqual(16);
    const cookie = (await request.storageState()).cookies.find((c) => c.name === CSRF_COOKIE);
    expect(cookie?.value).toBe(csrfToken);
    expect(cookie?.sameSite).toMatch(/Lax|Strict/);
  });
});

test.describe("Public API: POST /enquiries @phase1 @api @writes", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("without a CSRF token → 403 CSRF_FAILED", async ({ request }) => {
    const res = await request.post(api("/enquiries"), { data: validEnquiry() });
    await expectError(res, 403, "CSRF_FAILED");
  });

  test("with a wrong CSRF token → 403 CSRF_FAILED", async ({ request }) => {
    await csrfHeaders(request);
    const res = await request.post(api("/enquiries"), { data: validEnquiry(), headers: { "x-csrf-token": "qa-wrong-token" } });
    await expectError(res, 403, "CSRF_FAILED");
  });

  test("valid enquiry → 201 {ok: true}", async ({ request }) => {
    const headers = await csrfHeaders(request);
    const res = await request.post(api("/enquiries"), { data: validEnquiry(), headers });
    expect(res.status(), await res.text()).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
  });

  test("Hindi text and a <script> payload are accepted as plain text (201)", async ({ request }) => {
    const headers = await csrfHeaders(request);
    const res = await request.post(api("/enquiries"), {
      data: { ...validEnquiry(), name: "क्यूए टेस्टर", message: `${QA_TAG} नमस्ते <script>alert(1)</script> "><img src=x onerror=alert(1)>` },
      headers,
    });
    expect(res.status(), await res.text()).toBe(201);
  });

  test("honeypot `website` filled → 201 {ok: true} (silently dropped)", async ({ request }) => {
    const headers = await csrfHeaders(request);
    const res = await request.post(api("/enquiries"), { data: { ...validEnquiry(), website: "http://spam.example" }, headers });
    expect(res.status(), await res.text()).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    // "not saved" can only be checked via GET /admin/enquiries (Phase 6).
  });

  test("invalid payload → 422 VALIDATION_FAILED with per-field messages", async ({ request }) => {
    const headers = await csrfHeaders(request);
    const res = await request.post(api("/enquiries"), {
      data: { name: "", phone: "12345", email: "not-an-email", subject: "Pizza", message: "x".repeat(1001) },
      headers,
    });
    const body = await expectError(res, 422, "VALIDATION_FAILED");
    expect(Object.keys(body.error.fields ?? {}).sort()).toEqual(["email", "message", "name", "phone", "subject"]);
    expect(body.error.fields?.phone).toBe("Enter a valid 10-digit mobile number");
  });

  test("malformed JSON → 400 BAD_REQUEST", async ({ request }) => {
    const headers = await csrfHeaders(request);
    const res = await request.post(api("/enquiries"), {
      data: '{"name": "QA", ',
      headers: { ...headers, "content-type": "application/json" },
    });
    await expectError(res, 400, "BAD_REQUEST");
  });
});

test.describe("Public API: POST /stamp-orders @phase1 @api @writes", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("without a CSRF token → 403 CSRF_FAILED", async ({ request }) => {
    const res = await request.post(api("/stamp-orders"), { multipart: validStampFields() });
    await expectError(res, 403, "CSRF_FAILED");
  });

  test("valid order without an image → 201 {orderNo: VCS/STM/YYYY/NNNN}", async ({ request }) => {
    const headers = await csrfHeaders(request);
    const res = await request.post(api("/stamp-orders"), { multipart: validStampFields(), headers });
    expect(res.status(), await res.text()).toBe(201);
    const { orderNo } = (await res.json()) as { orderNo: string };
    expect(orderNo).toMatch(ORDER_NO_RE);
    expect(orderNo.split("/")[2]).toBe(String(new Date().getFullYear()));
  });

  test("valid order with a PNG reference image → 201 and order numbers increase", async ({ request }) => {
    const headers = await csrfHeaders(request);
    const nos: string[] = [];
    for (let i = 0; i < 2; i++) {
      const res = await request.post(api("/stamp-orders"), {
        multipart: { ...validStampFields(), [STAMP_ORDER_IMAGE_FIELD]: { name: "logo.png", mimeType: "image/png", buffer: TINY_PNG } },
        headers,
      });
      expect(res.status(), await res.text()).toBe(201);
      nos.push(((await res.json()) as { orderNo: string }).orderNo);
    }
    for (const n of nos) expect(n).toMatch(ORDER_NO_RE);
    expect(nos[0]).not.toBe(nos[1]);
  });

  test("image > 2 MB → 413 PAYLOAD_TOO_LARGE", async ({ request }) => {
    const headers = await csrfHeaders(request);
    const res = await request.post(api("/stamp-orders"), {
      multipart: { ...validStampFields(), [STAMP_ORDER_IMAGE_FIELD]: { name: "big.png", mimeType: "image/png", buffer: oversizePng() } },
      headers,
    });
    await expectError(res, 413, "PAYLOAD_TOO_LARGE");
  });

  for (const [label, file] of [
    ["renamed .exe", { name: "photo.png", mimeType: "image/png", buffer: FAKE_EXE }],
    ["HTML as .jpg", { name: "photo.jpg", mimeType: "image/jpeg", buffer: FAKE_HTML }],
    ["SVG with script", { name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') }],
  ] as const) {
    test(`non-image bytes (${label}) → 415 UNSUPPORTED_MEDIA`, async ({ request }) => {
      const headers = await csrfHeaders(request);
      const res = await request.post(api("/stamp-orders"), {
        multipart: { ...validStampFields(), [STAMP_ORDER_IMAGE_FIELD]: { ...file, buffer: Buffer.from(file.buffer) } },
        headers,
      });
      await expectError(res, 415, "UNSUPPORTED_MEDIA");
    });
  }

  test("invalid fields → 422 with fields (quantity 0 / 101, missing text and address, bad mobile)", async ({ request }) => {
    const headers = await csrfHeaders(request);
    for (const quantity of ["0", "101"]) {
      const res = await request.post(api("/stamp-orders"), {
        multipart: { ...validStampFields(), quantity, requiredText: "", address: "", mobile: "12345" },
        headers,
      });
      const body = await expectError(res, 422, "VALIDATION_FAILED");
      for (const f of ["quantity", "requiredText", "address", "mobile"]) expect(body.error.fields, f).toHaveProperty(f);
    }
  });
});
