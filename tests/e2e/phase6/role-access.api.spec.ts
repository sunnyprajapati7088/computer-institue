import type { BankDetailsDto } from "@vc/shared";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON } from "../support/env";
import { csrfHeaders } from "../support/phase1";
import { AuthClient } from "../support/phase2";
import {
  ADMIN_ROUTES,
  DUMMY_ID,
  DUMMY_SLUG,
  MALFORMED_IDS,
  MALFORMED_SLUGS,
  adminExpected,
  call,
  createStaffUser,
  deleteBank,
  expect,
  expectApiError,
  hasId,
  isWrite,
  meOk,
  probe,
  probeRaw,
  putBank,
  removeStaffUser,
  routeName,
  routePath,
  settingsOk,
  staffPassword,
  test,
} from "../support/phase6";

/**
 * Phase 6 ROLE MATRIX, table-driven over EVERY admin route of the contract (support/phase6.ts ADMIN_ROUTES:
 * Phase 3–5 admin routes + the whole "Phase 6: admin panel" list), desktop only (@api).
 *
 *  - anonymous (no session; writes carry a valid CSRF pair so the answer is about the session) → 401 UNAUTHENTICATED;
 *    a forged vc_session cookie → 401 too. Safe anywhere (nothing can change).
 *  - student → 403 FORBIDDEN on every route (ALLOW_WRITES: registers one worker student).
 *  - STAFF → 403 on ADMIN_ONLY routes, the normal answer elsewhere; ADMIN → never 403 (ALLOW_WRITES + QA_ADMIN_*;
 *    the STAFF user is created by the QA admin with POST /admin/users and deleted afterwards).
 *    Ids are a dummy UUID (→ 404), collection writes get an invalid `{}` body (→ 422), so nothing is created.
 *    DELETE /admin/settings/bank is only probed as STAFF/student here (as ADMIN it would clear the bank details:
 *    covered in admin.api.spec.ts). The bank setting is snapshotted and restored around this file anyway.
 *  - every write as ADMIN without a CSRF token (and with a wrong one) → 403 CSRF_FAILED.
 *  - every route with an id, as ADMIN: malformed ids (and an unknown UUID / slug) → 404, never 500.
 *
 * Assumptions to confirm with Backend: guards run before body validation (STAFF on an ADMIN_ONLY write with an invalid
 * body → 403, not 422); unknown AND malformed ids → 404 even when the id is not a UUID (no 400/422 for the id);
 * POST /admin/gallery with a JSON body (no file) → 400/415/422.
 */

const FORGED_COOKIE = "vc_session=qa-forged-" + "f".repeat(40);
const NOT_ALLOWED = [401, 403, 500];

/* ============================================================== anonymous (safe anywhere) */

test.describe("Admin role matrix: anonymous → 401 @phase6 @api @security", () => {
  for (const r of ADMIN_ROUTES) {
    test(`${routeName(r)} without a session → 401`, async ({ playwright }) => {
      const ctx = await playwright.request.newContext();
      try {
        const headers = isWrite(r) ? await csrfHeaders(ctx) : {};
        await expectApiError(await probeRaw(ctx, r, headers), 401, "UNAUTHENTICATED");
      } finally {
        await ctx.dispose();
      }
      if (r.method === "GET") {
        const forged = await playwright.request.newContext({ extraHTTPHeaders: { cookie: FORGED_COOKIE } });
        try {
          await expectApiError(await probeRaw(forged, r), 401, "UNAUTHENTICATED");
        } finally {
          await forged.dispose();
        }
      }
    });
  }
});

/* ============================================================== student */

test.describe("Admin role matrix: student → 403 @phase6 @api @security", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  for (const r of ADMIN_ROUTES) {
    test(`${routeName(r)} as a student → 403 FORBIDDEN`, async ({ matrixStudent }) => {
      await expectApiError(await probe(matrixStudent.client, r), 403, "FORBIDDEN");
    });
  }
});

/* ============================================================== staff + admin (+ CSRF, malformed ids) */

test.describe("Admin role matrix: staff and admin @phase6 @api @security", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  // A misbehaving API could clear the bank setting in the CSRF / staff probes: snapshot and restore it.
  let bankBefore: BankDetailsDto | undefined;
  test.beforeAll(async ({ admin }) => {
    bankBefore = (await settingsOk(admin)).bank;
  });
  test.afterAll(async ({ admin }) => {
    const now = (await settingsOk(admin)).bank;
    if (JSON.stringify(now ?? null) === JSON.stringify(bankBefore ?? null)) return;
    if (bankBefore) await putBank(admin, bankBefore);
    else await deleteBank(admin);
  });

  for (const r of ADMIN_ROUTES) {
    const expectStaff = r.adminOnly ? "403" : "allowed";
    test(`${routeName(r)}: STAFF ${expectStaff}, ADMIN not 403`, async ({ staff, admin }) => {
      const s = await probe(staff.client, r);
      if (r.adminOnly) {
        await expectApiError(s, 403, "FORBIDDEN");
      } else {
        const text = await s.text();
        expect(NOT_ALLOWED, `STAFF ${routeName(r)} → ${s.status()} ${text.slice(0, 300)}`).not.toContain(s.status());
        expect(adminExpected(r), `STAFF ${routeName(r)} → ${s.status()} ${text.slice(0, 300)}`).toContain(s.status());
      }
      if (r.destructive) return; // see header
      const a = await probe(admin, r);
      const text = await a.text();
      expect(NOT_ALLOWED, `ADMIN ${routeName(r)} → ${a.status()} ${text.slice(0, 300)}`).not.toContain(a.status());
      expect(adminExpected(r), `ADMIN ${routeName(r)} → ${a.status()} ${text.slice(0, 300)}`).toContain(a.status());
    });
  }

  test("STAFF: GET /auth/me says STAFF; POST /me/password works for staff (own account)", async ({ playwright, admin }) => {
    const s = await createStaffUser(playwright, admin, "STAFF");
    try {
      expect((await meOk(s.client)).role).toBe("STAFF");
      const next = staffPassword();
      const res = await s.client.changePassword(s.password, next);
      expect(res.status(), await res.text()).toBe(200);
      const fresh = await playwright.request.newContext();
      try {
        const login = await new AuthClient(fresh).login(s.email, next);
        expect(login.status(), "staff logs in with the new password").toBe(200);
      } finally {
        await fresh.dispose();
      }
    } finally {
      await removeStaffUser(admin, s);
    }
  });

  for (const r of ADMIN_ROUTES.filter(isWrite)) {
    test(`${routeName(r)} as ADMIN without / with a wrong CSRF token → 403 CSRF_FAILED`, async ({ admin }) => {
      await expectApiError(await probe(admin, r, { csrf: false }), 403, "CSRF_FAILED");
      const path = routePath(r, r.path.includes(":slug") ? DUMMY_SLUG : DUMMY_ID);
      const wrong = await call(admin, r.method, path, {
        csrf: false,
        headers: { "x-csrf-token": "qa-wrong-token-" + "0".repeat(20) },
        ...(r.method === "DELETE" ? {} : { data: r.body ?? {} }),
      });
      await expectApiError(wrong, 403, "CSRF_FAILED");
    });
  }

  for (const r of ADMIN_ROUTES.filter(hasId)) {
    test(`${routeName(r)} as ADMIN with unknown / malformed ids → 404, never 500`, async ({ admin }) => {
      const slug = r.path.includes(":slug");
      for (const id of [...(slug ? MALFORMED_SLUGS : MALFORMED_IDS), slug ? DUMMY_SLUG : DUMMY_ID]) {
        const res = await probe(admin, r, { id });
        await expectApiError(res, 404, "NOT_FOUND");
      }
    });
  }
});
