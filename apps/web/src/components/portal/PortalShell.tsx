"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { isStaffRole } from "@/lib/admission";
import { cn } from "@/lib/cn";
import { PORTAL_NAV, isPortalActive } from "@/lib/nav";
import { loadUnreadCount } from "@/lib/notifications";
import { loadSession, sessionStore, useSession } from "@/lib/session";
import { UnreadBadge } from "@/components/notifications/UnreadBadge";
import { Avatar } from "./Avatar";
import { LogoutButton } from "./LogoutButton";
import { redirectToLogin } from "./usePortalQuery";

const NOTIFICATIONS_HREF = "/dashboard/notifications";

function NavItems({ pathname, variant }: { pathname: string | null; variant: "side" | "tabs" }) {
  const side = variant === "side";
  return (
    <ul className={side ? "space-y-1" : "relative flex gap-2 overflow-x-auto pb-1"}>
      {PORTAL_NAV.map((item) => {
        const active = isPortalActive(pathname, item.href);
        const inner = (
          <>
            <Icon name={item.icon} size={18} className="shrink-0" />
            <span className="min-w-0">
              <span className="block">{item.label}</span>
              {side ? <span className="block text-xs font-normal text-ink-soft">{item.soon ? "Coming soon" : item.hint}</span> : null}
            </span>
            {item.soon && !side ? <Badge tone="neutral">Soon</Badge> : null}
            {item.href === NOTIFICATIONS_HREF ? <UnreadBadge className="ml-auto" /> : null}
          </>
        );
        const cls = cn(
          "flex min-h-11 items-center gap-3 rounded-md px-3 py-2 font-heading text-sm font-medium whitespace-nowrap",
          !side && "border border-border bg-surface",
        );
        return (
          <li key={item.href} className={side ? undefined : "shrink-0"}>
            {item.soon ? (
              <span aria-disabled="true" className={cn(cls, "cursor-not-allowed text-ink-soft")}>
                {inner}
                <span className="sr-only"> (coming soon)</span>
              </span>
            ) : (
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(cls, active ? "bg-brand-50 text-brand-700 ring-1 ring-brand-200" : "text-navy-900 hover:bg-muted hover:text-brand-700")}
              >
                {inner}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ActiveNavItems(props: { variant: "side" | "tabs" }) {
  return <NavItems pathname={usePathname()} {...props} />;
}

function PortalNav({ variant }: { variant: "side" | "tabs" }) {
  return (
    <Suspense fallback={<NavItems pathname={null} variant={variant} />}>
      <ActiveNavItems variant={variant} />
    </Suspense>
  );
}

/**
 * Student portal frame: sidebar (desktop) / scrollable tabs (mobile), the student card and Logout.
 * Verifies the session with GET /auth/me on entry; a 401 sends the student to /login?next=….
 * Staff accounts have no student profile: they are sent to the admin area. Printing shows only the page content.
 * During an online exam (`html[data-exam-focus]`) the menu is hidden: see globals.css.
 */
export function PortalShell({ children }: { children: ReactNode }) {
  const { status, me } = useSession("none");
  const router = useRouter();

  useEffect(() => {
    if (isStaffRole(me?.role)) router.replace("/admin");
  }, [me?.role, router]);

  useEffect(() => {
    if (sessionStore.get().status === "authenticated") return;
    void loadSession().then((r) => {
      if (!r.me && r.unauthenticated) redirectToLogin();
    });
  }, []);

  // Unread notifications badge in the menu (students only).
  useEffect(() => {
    if (me?.role === "STUDENT") void loadUnreadCount();
  }, [me?.role]);

  const name = me?.fullName ?? me?.email;
  const ready = status === "authenticated" && me;

  return (
    <div className="bg-canvas print:bg-white">
      <Container className="py-6 sm:py-10 print:max-w-none print:p-0">
        <p data-site-chrome="" className="mb-4 text-sm font-semibold tracking-wide text-brand-700 uppercase print:hidden">
          Student Portal <span lang="hi" className="normal-case">· छात्र पोर्टल</span>
        </p>
        <div data-portal-grid="" className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] print:block">
          <aside data-site-chrome="" className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:self-start print:hidden" aria-label="Student portal">
            <div className="flex items-center gap-3 rounded-lg border border-border bg-surface p-4 shadow-card">
              {ready ? (
                <>
                  <Avatar src={me.photoUrl} name={name} size={48} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-heading font-semibold text-navy-900">{name}</p>
                    <p className="text-sm text-ink-soft">{me.regNo ? `Reg ID: ${me.regNo}` : "Student"}</p>
                  </div>
                </>
              ) : (
                <>
                  <Skeleton className="size-12 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </>
              )}
              <LogoutButton className="lg:hidden" />
            </div>
            <nav aria-label="Portal" className="lg:hidden">
              <PortalNav variant="tabs" />
            </nav>
            <nav aria-label="Portal menu" className="hidden rounded-lg border border-border bg-surface p-2 shadow-card lg:block">
              <PortalNav variant="side" />
              <div className="mt-2 border-t border-border pt-2">
                <LogoutButton className="w-full" />
              </div>
            </nav>
          </aside>
          <div className="min-w-0">{children}</div>
        </div>
      </Container>
    </div>
  );
}
