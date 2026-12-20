import { expect, test, type Page } from "@playwright/test";
import { ENQUIRY_SUBJECTS, enquirySchema } from "@vc/shared";
import { ALLOW_WRITES, WRITES_SKIP_REASON } from "../support/env";
import { QA_TAG, blockApiWrites, recordApiWrites, setControl } from "../support/phase1";

/**
 * Phase 1: Contact enquiry form (/contact → POST /api/v1/enquiries).
 * UI tests mock the POST with page.route(), so they never reach the server (read-only safe).
 * The one real submit at the bottom needs ALLOW_WRITES=1. API-level checks live in public-api.api.spec.ts.
 */

const form = (page: Page) => page.getByRole("main").locator("form").first();
const fields = (page: Page) => {
  const f = form(page);
  return {
    name: f.locator(`[name="name"]`),
    phone: f.locator(`[name="phone"]`),
    email: f.locator(`[name="email"]`),
    subject: f.locator(`[name="subject"]`),
    message: f.locator(`[name="message"]`),
    submit: f.getByRole("button", { name: /send|submit/i }).first(),
  };
};

async function fillValid(page: Page, overrides: Partial<Record<"name" | "phone" | "email" | "message", string>> = {}) {
  const f = fields(page);
  await f.name.fill(overrides.name ?? "QA Tester");
  await f.phone.fill(overrides.phone ?? "9876543210");
  await f.email.fill(overrides.email ?? "qa@example.test");
  await setControl(f.subject, ENQUIRY_SUBJECTS[0]);
  await f.message.fill(overrides.message ?? `${QA_TAG} Please ignore: automated enquiry from the Playwright suite.`);
}

test.describe("Enquiry form (UI, mocked API) @phase1", () => {
  test("empty submit shows client validation messages and sends nothing", async ({ page }) => {
    const blocked = await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/contact");
    await fields(page).submit.click();
    await expect(form(page)).toContainText("Full name is required");
    await expect(form(page)).toContainText("Enter a valid 10-digit mobile number");
    await expect(form(page)).toContainText("Enter a valid email address");
    await expect(form(page)).toContainText("Message is required");
    await expect(fields(page).name).toHaveAttribute("aria-invalid", "true");
    expect(sent, "no POST on invalid form").toEqual([]);
    expect(blocked).toEqual([]);
  });

  test("invalid mobile numbers are rejected on the client", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/contact");
    for (const bad of ["12345", "5123456789"]) {
      await fillValid(page, { phone: bad });
      await fields(page).submit.click();
      await expect(form(page)).toContainText("Enter a valid 10-digit mobile number");
      await expect(fields(page).phone).toHaveAttribute("aria-invalid", "true");
    }
    expect(sent).toEqual([]);
  });

  test("valid submit sends a contract-valid JSON body and shows a thank-you message", async ({ page }) => {
    await blockApiWrites(page);
    const bodies: unknown[] = [];
    await page.route("**/api/v1/enquiries", async (route) => {
      bodies.push(route.request().postDataJSON());
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await page.goto("/contact");
    await fillValid(page);
    await fields(page).submit.click();
    await expect(page.getByText(/thank you|thanks|received/i).first()).toBeVisible();
    expect(bodies).toHaveLength(1);
    const parsed = enquirySchema.safeParse(bodies[0]);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
  });

  test("server 422 field errors are shown on the matching fields", async ({ page }) => {
    await blockApiWrites(page);
    const serverMsg = "QA: the server rejected this mobile number";
    await page.route("**/api/v1/enquiries", (route) =>
      route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "VALIDATION_FAILED", message: "Please check the form.", fields: { phone: serverMsg } } }),
      }),
    );
    await page.goto("/contact");
    await fillValid(page);
    await fields(page).submit.click();
    await expect(form(page)).toContainText(serverMsg);
    await expect(fields(page).phone).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText(/thank you/i)).toHaveCount(0);
  });

  test("double click on submit sends exactly one request", async ({ page }) => {
    await blockApiWrites(page);
    let count = 0;
    await page.route("**/api/v1/enquiries", async (route) => {
      count++;
      await new Promise((r) => setTimeout(r, 800));
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await page.goto("/contact");
    await fillValid(page);
    await fields(page).submit.dblclick();
    await page.keyboard.press("Enter").catch(() => {});
    await expect(page.getByText(/thank you|thanks|received/i).first()).toBeVisible();
    expect(count).toBe(1);
  });

  test("429 from the server shows a friendly 'too many' message", async ({ page }) => {
    await blockApiWrites(page);
    await page.route("**/api/v1/enquiries", (route) =>
      route.fulfill({
        status: 429,
        contentType: "application/json",
        headers: { "Retry-After": "60" },
        body: JSON.stringify({ error: { code: "RATE_LIMITED", message: "Too many requests. Please wait and try again." } }),
      }),
    );
    await page.goto("/contact");
    await fillValid(page);
    await fields(page).submit.click();
    await expect(page.getByText(/too many|try again/i).first()).toBeVisible();
  });

  test("?subject= from a Janseva Apply link preselects the subject", async ({ page }) => {
    await page.goto("/janseva-kendra");
    const apply = page.getByRole("main").locator('a[href^="/contact?subject="]').first();
    await expect(apply, "Janseva Apply link with ?subject=").toBeAttached();
    await apply.click();
    await expect(page).toHaveURL(/\/contact\?subject=/);
    const subject = fields(page).subject;
    const selected = await subject.evaluate((el) =>
      el instanceof HTMLSelectElement ? el.selectedOptions[0]?.textContent ?? "" : (el as HTMLInputElement).value,
    );
    expect(selected).toMatch(/janseva/i);
  });

  test("?subject= in the URL preselects the subject (label or code)", async ({ page }) => {
    await page.goto(`/contact?subject=${encodeURIComponent("Custom Stamp / Mohar")}`);
    const asLabel = await fields(page).subject.evaluate((el) =>
      el instanceof HTMLSelectElement ? el.selectedOptions[0]?.textContent ?? "" : (el as HTMLInputElement).value,
    );
    if (!/stamp/i.test(asLabel)) {
      await page.goto("/contact?subject=STAMP");
    }
    const selected = await fields(page).subject.evaluate((el) =>
      el instanceof HTMLSelectElement ? el.selectedOptions[0]?.textContent ?? "" : (el as HTMLInputElement).value,
    );
    expect(selected).toMatch(/stamp/i);
  });
});

test.describe("Enquiry form (real submit) @phase1 @writes", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("valid enquiry is saved (201) and the thank-you message is shown", async ({ page }) => {
    const responses: number[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/api/v1/enquiries") && r.request().method() === "POST") responses.push(r.status());
    });
    await page.goto("/contact");
    await fillValid(page, { message: `${QA_TAG} Hindi: नमस्ते, कृपया अनदेखा करें। <script>alert(1)</script>` });
    await fields(page).submit.click();
    await expect(page.getByText(/thank you|thanks|received/i).first()).toBeVisible({ timeout: 20_000 });
    expect(responses).toEqual([201]);
  });
});
