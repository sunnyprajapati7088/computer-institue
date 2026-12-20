// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "../proxy";

const req = (path: string, session?: string) =>
  new NextRequest(new URL(path, "http://localhost:3120"), { headers: session ? { cookie: `vc_session=${session}` } : {} });

const location = (res: Response) => {
  const l = res.headers.get("location");
  return l ? new URL(l).pathname + new URL(l).search : null;
};

describe("proxy route protection", () => {
  it("sends anonymous visitors of /dashboard/** to /login?next=…", () => {
    expect(location(proxy(req("/dashboard")))).toBe("/login?next=%2Fdashboard");
    expect(location(proxy(req("/dashboard/profile?x=1")))).toBe("/login?next=%2Fdashboard%2Fprofile%3Fx%3D1");
    expect(location(proxy(req("/dashboard/certificates")))).toBe("/login?next=%2Fdashboard%2Fcertificates");
    expect(location(proxy(req("/dashboard/certificates/c1")))).toBe("/login?next=%2Fdashboard%2Fcertificates%2Fc1");
  });

  it("protects /admin and /admin/** the same way (role checks are the API's job)", () => {
    expect(location(proxy(req("/admin")))).toBe("/login?next=%2Fadmin");
    expect(location(proxy(req("/admin/admissions?status=ALL&q=sita")))).toBe("/login?next=%2Fadmin%2Fadmissions%3Fstatus%3DALL%26q%3Dsita");
    expect(location(proxy(req("/admin/admissions/abc", "tok")))).toBeNull();
    expect(location(proxy(req("/administrator")))).toBeNull();
    expect(config.matcher).toEqual(expect.arrayContaining(["/admin", "/admin/:path*"]));
  });

  it("protects the Phase 6 admin pages and student notifications, keeping the list filters in ?next", () => {
    expect(location(proxy(req("/admin/stamp-orders?status=NEW")))).toBe("/login?next=%2Fadmin%2Fstamp-orders%3Fstatus%3DNEW");
    expect(location(proxy(req("/admin/users")))).toBe("/login?next=%2Fadmin%2Fusers");
    expect(location(proxy(req("/dashboard/notifications")))).toBe("/login?next=%2Fdashboard%2Fnotifications");
    expect(location(proxy(req("/admin/audit-log", "tok")))).toBeNull();
  });

  it("lets a request with a session cookie through to the dashboard", () => {
    expect(location(proxy(req("/dashboard/password", "tok")))).toBeNull();
  });

  it("sends signed-in visitors of /login and /register to the dashboard (or a safe next)", () => {
    expect(location(proxy(req("/login", "tok")))).toBe("/dashboard");
    expect(location(proxy(req("/register", "tok")))).toBe("/dashboard");
    expect(location(proxy(req("/login?next=%2Fdashboard%2Fprofile", "tok")))).toBe("/dashboard/profile");
    expect(location(proxy(req("/login?next=https%3A%2F%2Fevil.example", "tok")))).toBe("/dashboard");
  });

  it("shows /login after an expired session and drops the stale cookie (no redirect loop)", () => {
    const res = proxy(req("/login?session=expired", "stale"));
    expect(location(res)).toBeNull();
    expect(res.headers.get("set-cookie")).toMatch(/vc_session=;/);
  });

  it("leaves anonymous visitors on /login and /register", () => {
    expect(location(proxy(req("/login")))).toBeNull();
    expect(location(proxy(req("/register/verify?email=a%40b.in")))).toBeNull();
  });
});
