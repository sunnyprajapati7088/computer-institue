import { describe, expect, it } from "vitest";
import { loginUrl, safeNextPath } from "../redirect";

describe("safeNextPath (open-redirect guard)", () => {
  it.each([
    ["/dashboard/profile", "/dashboard/profile"],
    ["/dashboard?tab=1#x", "/dashboard?tab=1#x"],
    ["/courses/ccc", "/courses/ccc"],
  ])("keeps same-site path %s", (raw, out) => expect(safeNextPath(raw)).toBe(out));

  it.each([
    null,
    "",
    "https://evil.example/phish",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "dashboard",
    "/\r\nSet-Cookie:x",
    "/\tevil",
    "/login",
    "/register/verify",
  ])("falls back for %s", (raw) => expect(safeNextPath(raw)).toBe("/dashboard"));

  it("builds a login URL with a safe next only", () => {
    expect(loginUrl("/dashboard/profile", { session: "expired" })).toBe("/login?next=%2Fdashboard%2Fprofile&session=expired");
    expect(loginUrl("https://evil.example")).toBe("/login");
  });
});
