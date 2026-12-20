import { expect, test } from "@playwright/test";
import { COURSES, JANSEVA_GROUPS, SITE, STAMP_TYPES, formatINR, whatsappLink } from "@vc/shared";
import {
  COURSE_PAGES,
  NAV_LINKS,
  PHASE1_PAGES,
  STATIC_PAGES,
  collectConsoleErrors,
  horizontalOverflow,
} from "../support/phase1";

/**
 * Phase 1: public pages (PROJECT_PLAN §1.1). Read-only: safe against any environment.
 * Content facts come from @vc/shared (COURSES, JANSEVA_GROUPS, STAMP_TYPES, SITE).
 */

test.describe("Every public page @phase1", () => {
  for (const path of PHASE1_PAGES) {
    test(`${path}: 200, one h1, title, meta description, no console errors, no horizontal scroll at 360 px`, async ({ page }) => {
      const errors = collectConsoleErrors(page);
      await page.setViewportSize({ width: 360, height: 740 });
      const res = await page.goto(path);
      expect(res?.status(), "HTTP status").toBe(200);
      await page.waitForLoadState("networkidle");

      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).not.toBeEmpty();
      expect((await page.title()).trim(), "<title>").not.toBe("");
      const description = await page.locator('meta[name="description"]').first().getAttribute("content");
      expect(description?.trim() ?? "", "meta description").not.toBe("");

      expect(await horizontalOverflow(page), "horizontal overflow (px) at 360 px").toBeLessThanOrEqual(1);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  test("every page has a unique <title>", async ({ page }) => {
    test.setTimeout(120_000);
    const byTitle = new Map<string, string[]>();
    for (const path of PHASE1_PAGES) {
      await page.goto(path);
      const t = (await page.title()).trim();
      byTitle.set(t, [...(byTitle.get(t) ?? []), path]);
    }
    const dupes = [...byTitle].filter(([, paths]) => paths.length > 1).map(([t, paths]) => `"${t}": ${paths.join(", ")}`);
    expect(dupes, dupes.join("\n")).toEqual([]);
  });
});

test.describe("Navigation @phase1", () => {
  test("header nav links lead to the right pages", async ({ page, isMobile }) => {
    for (const { name, path } of NAV_LINKS) {
      await page.goto(path === "/" ? "/about" : "/");
      const header = page.getByRole("banner").first();
      if (isMobile) {
        await header.getByRole("button", { name: /menu/i }).first().click();
      }
      // The mobile menu panel may live outside <header> (aria-controls); visible links only, header ones come first.
      const link = (isMobile ? page : header).getByRole("link", { name }).filter({ visible: true }).first();
      await expect(link, `nav link ${name}`).toBeVisible();
      await link.click();
      await expect(page).toHaveURL((u) => u.pathname === path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });

  test("footer links to Privacy, Terms and Certificate Verification", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    for (const href of ["/privacy", "/terms", "/certificate-verification"]) {
      await expect(footer.locator(`a[href="${href}"]`).first(), href).toBeAttached();
    }
  });
});

test.describe("Page content parity @phase1", () => {
  test("Computer Education lists all 13 courses with name, fee and a detail link", async ({ page }) => {
    await page.goto("/computer-education");
    const main = page.getByRole("main");
    for (const c of COURSES) {
      await expect(main.locator(`a[href="/courses/${c.slug}"]`).first(), c.slug).toBeAttached();
      await expect(main, c.name).toContainText(c.name);
      await expect(main, `${c.name} fee`).toContainText(formatINR(c.fee));
    }
  });

  for (const c of COURSES) {
    test(`/courses/${c.slug}: name, fee, syllabus, Apply / WhatsApp / Call`, async ({ page }) => {
      const res = await page.goto(`/courses/${c.slug}`);
      expect(res?.status()).toBe(200);
      const main = page.getByRole("main");
      await expect(page.getByRole("heading", { level: 1 })).toContainText(c.name);
      await expect(main).toContainText(formatINR(c.fee));
      await expect(main).toContainText(c.syllabus[0]);
      await expect(main.getByRole("link", { name: /apply/i }).or(main.getByRole("button", { name: /apply/i })).first()).toBeVisible();
      expect(await main.locator(`a[href^="${whatsappLink()}"]`).count(), "WhatsApp link").toBeGreaterThan(0);
      expect(await main.locator('a[href^="tel:"]').count(), "Call link").toBeGreaterThan(0);
    });
  }

  test("unknown course slug → not-found page that search engines won't index", async ({ page }) => {
    // Course pages use Partial Prerendering so admin-added courses appear without a redeploy; an unknown
    // slug therefore streams the not-found UI with HTTP 200 + <meta name="robots" content="noindex"> (a
    // "soft 404", which search engines treat as not-found). A hard 404 is accepted too.
    const res = await page.goto("/courses/qa-no-such-course");
    expect([200, 404]).toContain(res?.status());
    await expect(page.getByText(/404|not found/i).first()).toBeVisible();
    if (res?.status() === 200) {
      await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(1);
    }
  });

  test("Janseva Kendra: 5 groups, every service, and the not-official disclaimer", async ({ page }) => {
    await page.goto("/janseva-kendra");
    const main = page.getByRole("main");
    expect(JANSEVA_GROUPS).toHaveLength(5);
    for (const g of JANSEVA_GROUPS) {
      await expect(main.getByRole("heading", { name: g.name }).first(), g.name).toBeVisible();
      for (const s of g.services) await expect(main, s.name).toContainText(s.name);
    }
    await expect(page.getByText(/not an official government website/i).first()).toBeVisible();
    // Apply goes to the contact form.
    expect(await main.locator('a[href^="/contact"]').count(), "Apply → /contact links").toBeGreaterThan(0);
  });

  test("Stamps: 10 stamp types with size and price, and an order form with an image upload", async ({ page }) => {
    await page.goto("/stamps");
    const main = page.getByRole("main");
    expect(STAMP_TYPES).toHaveLength(10);
    for (const s of STAMP_TYPES) {
      await expect(main, s.name).toContainText(s.name);
      await expect(main, `${s.name} size`).toContainText(s.size);
      await expect(main, `${s.name} price`).toContainText(formatINR(s.price));
    }
    const file = main.locator('input[type="file"]');
    await expect(file).toHaveCount(1);
    expect(await file.getAttribute("accept")).toMatch(/image\//);
  });

  test("Gallery shows photos or an empty state", async ({ page }) => {
    await page.goto("/gallery");
    await page.waitForLoadState("networkidle");
    const main = page.getByRole("main");
    const images = await main.locator("img").count();
    if (images === 0) {
      await expect(main.getByText(/no photos|coming soon|no images|empty|check back/i).first()).toBeVisible();
    } else {
      // Every gallery image has alt text.
      const missingAlt = await main.locator("img:not([alt])").count();
      expect(missingAlt).toBe(0);
    }
  });

  test("Contact: address, phones, hours and the enquiry form", async ({ page }) => {
    await page.goto("/contact");
    const main = page.getByRole("main");
    await expect(main).toContainText(SITE.address.line1);
    for (const p of SITE.phones) expect(await page.locator(`a[href^="tel:"][href*="${p}"]`).count(), p).toBeGreaterThan(0);
    await expect(main.locator("form")).toHaveCount(1);
  });

  test("About, Privacy, Terms have matching headings", async ({ page }) => {
    for (const [path, re] of [["/about", /about/i], ["/privacy", /privacy/i], ["/terms", /terms/i]] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }), path).toHaveText(re);
    }
  });

  test("Home shows the four stats and links to the popular courses", async ({ page }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    for (const s of SITE.stats) await expect(main, s.label).toContainText(s.label);
    for (const c of COURSES.filter((x) => x.popular)) {
      await expect(main.locator(`a[href="/courses/${c.slug}"]`).first(), c.slug).toBeAttached();
    }
  });
});

test.describe("SEO files @phase1", () => {
  test("sitemap.xml lists every public page and course", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toMatch(/xml/);
    const xml = await res.text();
    expect(xml).toContain("<urlset");
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1].trim()).pathname.replace(/\/$/, "") || "/");
    const missing = [...STATIC_PAGES, ...COURSE_PAGES].filter((p) => !locs.includes(p));
    expect(missing, `missing from sitemap: ${missing.join(", ")}`).toEqual([]);
    // Private portal routes must not be advertised.
    expect(locs.filter((p) => /^\/(dashboard|admin|login|register)/.test(p))).toEqual([]);
  });

  test("robots.txt has a User-agent rule and points at the sitemap", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const txt = await res.text();
    expect(txt).toMatch(/^user-agent:/im);
    expect(txt).toMatch(/^sitemap:\s*\S+\/sitemap\.xml/im);
  });
});
