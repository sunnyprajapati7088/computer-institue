import { expect, test, type Page } from "@playwright/test";
import { STAMP_ORDER_IMAGE_FIELD, STAMP_TYPES } from "@vc/shared";
import { ALLOW_WRITES, WRITES_SKIP_REASON } from "../support/env";
import { ORDER_NO_RE, QA_TAG, TINY_PNG, blockApiWrites, oversizePng, recordApiWrites, setControl } from "../support/phase1";

/**
 * Phase 1: Stamp order form (/stamps → multipart POST /api/v1/stamp-orders).
 * UI tests mock the POST (read-only safe); the real orders at the bottom need ALLOW_WRITES=1.
 * Upload abuse at the API level (413/415) lives in public-api.api.spec.ts.
 */

const form = (page: Page) => page.getByRole("main").locator("form").first();
const fields = (page: Page) => {
  const f = form(page);
  return {
    name: f.locator(`[name="customerName"]`),
    mobile: f.locator(`[name="mobile"]`),
    email: f.locator(`[name="email"]`),
    stampType: f.locator(`[name="stampType"]`),
    size: f.locator(`[name="size"]`),
    quantity: f.locator(`[name="quantity"]`),
    text: f.locator(`[name="requiredText"]`),
    address: f.locator(`[name="address"]`),
    file: f.locator('input[type="file"]').first(),
    submit: f.getByRole("button", { name: /order|submit|send/i }).first(),
  };
};

async function fillValid(page: Page) {
  const f = fields(page);
  await f.name.fill("QA Tester");
  await f.mobile.fill("9876543210");
  await f.email.fill("qa@example.test");
  await setControl(f.stampType, STAMP_TYPES[0].name);
  // Size may be derived from the type (read-only) or editable.
  if (await f.size.isEditable().catch(() => false)) {
    const current = await f.size.inputValue().catch(() => "");
    if (!current) await setControl(f.size, STAMP_TYPES[0].size).catch(() => setControl(f.size));
  }
  await f.quantity.fill("1");
  await f.text.fill(`${QA_TAG} VISHAL COMPUTERS`);
  await f.address.fill(`${QA_TAG} Seohara, Bijnor`);
}

test.describe("Stamp order form (UI, mocked API) @phase1", () => {
  test("empty submit shows validation messages and sends nothing", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/stamps");
    await fields(page).submit.click();
    await expect(form(page)).toContainText("Enter a valid 10-digit mobile number");
    await expect(form(page)).toContainText(/is required/);
    expect(sent).toEqual([]);
  });

  test("quantity 0 and 101 are rejected on the client", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/stamps");
    await fillValid(page);
    for (const [q, msg] of [["0", "Quantity must be at least 1"], ["101", "Quantity must be at most 100"]] as const) {
      await fields(page).quantity.fill(q);
      await fields(page).submit.click();
      // Either our message, or the browser's native min/max constraint blocks the submit.
      const shown = await form(page).getByText(msg).count();
      if (shown === 0) {
        const nativeInvalid = await fields(page).quantity.evaluate((el) => !(el as HTMLInputElement).checkValidity());
        expect(nativeInvalid, `quantity ${q} must be rejected`).toBe(true);
      }
    }
    expect(sent).toEqual([]);
  });

  test("oversize reference image (> 2 MB) is rejected on the client", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/stamps");
    await fields(page).file.setInputFiles({ name: "too-big.png", mimeType: "image/png", buffer: oversizePng() });
    await expect(form(page).getByText(/too large|maximum size|2 MB/i).first()).toBeVisible();
    await expect(fields(page).file).toHaveAttribute("aria-invalid", "true");
    expect(sent).toEqual([]);
  });

  test("non-image file type is rejected on the client", async ({ page }) => {
    await blockApiWrites(page);
    await page.goto("/stamps");
    await fields(page).file.setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 qa") });
    await expect(form(page).getByText(/only .*(jpeg|png|webp).*allowed|choose a .*(jpeg|png|webp)/i).first()).toBeVisible();
  });

  test("valid order with an image is sent as multipart and the order number is shown", async ({ page }) => {
    await blockApiWrites(page);
    const seen: { contentType: string; body: string }[] = [];
    await page.route("**/api/v1/stamp-orders", async (route) => {
      const req = route.request();
      seen.push({ contentType: (await req.allHeaders())["content-type"] ?? "", body: req.postDataBuffer()?.toString("latin1") ?? "" });
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ orderNo: "VCS/STM/2026/0042" }) });
    });
    await page.goto("/stamps");
    await fillValid(page);
    await fields(page).file.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: TINY_PNG });
    await fields(page).submit.click();
    await expect(page.getByText("VCS/STM/2026/0042").first()).toBeVisible();
    expect(seen).toHaveLength(1);
    expect(seen[0].contentType).toMatch(/^multipart\/form-data/);
    expect(seen[0].body).toContain(`name="${STAMP_ORDER_IMAGE_FIELD}"`);
    for (const f of ["customerName", "mobile", "stampType", "quantity", "requiredText", "address"]) {
      expect(seen[0].body, `multipart field ${f}`).toContain(`name="${f}"`);
    }
  });

  test("server 413 / 415 errors are shown to the user", async ({ page }) => {
    await blockApiWrites(page);
    let status = 413;
    await page.route("**/api/v1/stamp-orders", (route) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify({
          error: status === 413
            ? { code: "PAYLOAD_TOO_LARGE", message: "QA: file too large on the server" }
            : { code: "UNSUPPORTED_MEDIA", message: "QA: not an image on the server" },
        }),
      }),
    );
    await page.goto("/stamps");
    await fillValid(page);
    await fields(page).file.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: TINY_PNG });
    await fields(page).submit.click();
    await expect(page.getByText(/too large|QA: file too large/i).first()).toBeVisible();
    status = 415;
    await fields(page).submit.click();
    await expect(page.getByText(/not an image|image|QA: not an image/i).first()).toBeVisible();
  });
});

test.describe("Stamp order (real submit) @phase1 @writes", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("order with a reference image is saved and shows a VCS/STM order number", async ({ page }) => {
    await page.goto("/stamps");
    await fillValid(page);
    await fields(page).file.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: TINY_PNG });
    const respP = page.waitForResponse((r) => r.url().includes("/api/v1/stamp-orders") && r.request().method() === "POST", { timeout: 30_000 });
    await fields(page).submit.click();
    const resp = await respP;
    expect(resp.status()).toBe(201);
    const { orderNo } = (await resp.json()) as { orderNo: string };
    expect(orderNo).toMatch(ORDER_NO_RE);
    await expect(page.getByText(orderNo).first()).toBeVisible();
  });
});
