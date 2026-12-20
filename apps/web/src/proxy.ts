import { SESSION_COOKIE } from "@vc/shared";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/redirect";

/**
 * Route protection (Next 16 "proxy", formerly middleware). It only checks whether the `vc_session` cookie is
 * present; the API decides whether the session is valid. If it is not, portal pages get 401 from the API and
 * send the visitor to /login?session=expired, where this proxy deletes the stale cookie so no redirect loop
 * can happen between /login and /dashboard. /admin is protected the same way (role checks are the API's job).
 */
const isDashboard = (p: string) => p === "/dashboard" || p.startsWith("/dashboard/");
/** Admin area: same cookie check; the API answers 403 for a signed-in student and the page says so. */
const isAdmin = (p: string) => p === "/admin" || p.startsWith("/admin/");
const isGuestOnly = (p: string) => p === "/login" || p === "/register" || p.startsWith("/register/");

export function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);

  if (isDashboard(pathname) || isAdmin(pathname)) {
    if (hasSession) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }

  if (isGuestOnly(pathname)) {
    if (searchParams.get("session") === "expired") {
      const res = NextResponse.next();
      if (hasSession) res.cookies.delete(SESSION_COOKIE);
      return res;
    }
    if (hasSession) {
      const url = request.nextUrl.clone();
      const target = safeNextPath(pathname === "/login" ? searchParams.get("next") : null);
      const [path, query = ""] = target.split("#")[0].split("?");
      url.pathname = path;
      url.search = query ? `?${query}` : "";
      url.hash = "";
      return NextResponse.redirect(url);
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard", "/dashboard/:path*", "/admin", "/admin/:path*", "/login", "/register", "/register/:path*"],
};
