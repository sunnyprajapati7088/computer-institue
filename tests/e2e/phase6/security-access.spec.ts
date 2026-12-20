/**
 * Phase 3–6: IDOR and role-based access. This file used to hold fixme placeholders; everything is covered now:
 *  - Admission IDOR + student → 403 on /admin/admissions: phase3/admissions.api.spec.ts; print-page IDOR:
 *    phase3/admission-journeys.spec.ts.
 *  - Attempt IDOR + student → 403 on POST /admin/attempts/:id/reset: phase4/exams.api.spec.ts.
 *  - Certificate IDOR, student → 403 on revoke/restore, anonymous → 401: phase5/certificates.api.spec.ts.
 *  - Anonymous → 401, student → 403, STAFF → 403 on ADMIN_ONLY / allowed elsewhere, ADMIN never 403, writes without
 *    CSRF → 403, malformed ids → 404 on EVERY admin route: phase6/role-access.api.spec.ts (table in support/phase6.ts).
 *  - Every admin write audited with the actor email: phase6/admin.api.spec.ts (expectAudit in each behaviour test).
 *  - Admin UI for non-admins: student → "no access" (phase3/admission-journeys.spec.ts), STAFF → admin-only-panel and
 *    menu without ADMIN-only pages (phase6/admin-ui.spec.ts mocked, phase6/admin-journeys.spec.ts real).
 *  - Notification IDOR (another student's ids ignored on POST /me/notifications/read): phase6/admin.api.spec.ts.
 * No tests remain here.
 */
export {};
