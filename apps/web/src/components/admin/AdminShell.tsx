"use client";

import type { MeDto } from "@vc/shared";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useId, useState, type ReactNode } from "react";
import { LogoutButton } from "@/components/portal/LogoutButton";
import { redirectToLogin } from "@/components/portal/usePortalQuery";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { isStaffRole } from "@/lib/admission";
import { cn } from "@/lib/cn";
import { ADMIN_NAV_GROUPS, adminNavFor, isAdminActive, isAdminOnlyPath } from "@/lib/nav";
import { loadSession, sessionStore, useSession } from "@/lib/session";
import { NoAccess } from "./NoAccess";
import { AdminOnlyPanel } from "./table/AdminOnlyPanel";

const roleLabel = (role?: string) => (role === "ADMIN" ? "Administrator" : role === "STAFF" ? "Staff" : "Student");

function NavGroups({ pathname, role, onNavigate }: { pathname: string | null; role?: string; onNavigate: () => void }) {
  // Until the role is known only the shared items show, so STAFF never sees ADMIN-only links flash.
  const items = adminNavFor(role);
  return (
    <div className="space-y-3">
      {ADMIN_NAV_GROUPS.map((g) => {
        const groupItems = items.filter((i) => i.group === g.id);
        if (groupItems.length === 0) return null;
        return (
          <div key={g.id}>
            <p id={`admin-nav-${g.id}`} className="px-3 pb-1 text-xs font-semibold tracking-wide text-ink-soft uppercase">
              {g.label}
            </p>
            <ul aria-labelledby={`admin-nav-${g.id}`} className="space-y-0.5">
              {groupItems.map((item) => {
                const active = isAdminActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onNavigate={onNavigate}
                      aria-current={active ? "page" : undefined}
                      data-testid="admin-nav-link"
                      className={cn(
                        "flex min-h-11 items-center gap-3 rounded-md px-3 py-2 font-heading text-sm font-medium",
                        active ? "bg-brand-50 text-brand-700 ring-1 ring-brand-200" : "text-navy-900 hover:bg-muted hover:text-brand-700",
                      )}
                    >
                      <Icon name={item.icon} size={18} className="shrink-0" />
                      <span className="min-w-0">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function Frame({ pathname, me, ready, children }: { pathname: string | null; me: MeDto | null; ready: boolean; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const role = ready ? me?.role : undefined;
  const forbidden = ready && !isStaffRole(role);
  const adminOnly = ready && role === "STAFF" && isAdminOnlyPath(pathname);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] print:block">
      <aside className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto print:hidden" aria-label="Admin panel">
        <div className="flex items-center gap-3 rounded-lg border border-border bg-surface p-4 shadow-card">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-navy-900 text-white">
            <Icon name="shieldCheck" size={20} />
          </span>
          <div className="min-w-0 flex-1">
            {ready && me ? (
              <>
                <p className="truncate font-heading font-semibold text-navy-900">{me.fullName ?? me.email}</p>
                <p className="text-sm text-ink-soft" data-testid="admin-role" data-role={me.role}>
                  {roleLabel(me.role)}
                </p>
              </>
            ) : (
              <div className="space-y-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-16" />
              </div>
            )}
          </div>
          <LogoutButton className="lg:hidden" />
        </div>
        <nav aria-label="Admin menu" className="rounded-lg border border-border bg-surface p-2 shadow-card">
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={() => setMenuOpen((o) => !o)}
            className="flex min-h-11 w-full items-center justify-between rounded-md px-3 font-heading text-sm font-semibold text-navy-900 hover:bg-muted lg:hidden"
          >
            <span className="flex items-center gap-2">
              <Icon name="menu" size={18} />
              Admin menu
            </span>
            <Icon name="chevronDown" size={18} className={cn("transition-transform", menuOpen && "rotate-180")} />
          </button>
          <div id={menuId} className={cn("mt-2 lg:mt-0 lg:block", menuOpen ? "block" : "hidden")}>
            <NavGroups pathname={pathname} role={role} onNavigate={() => setMenuOpen(false)} />
          </div>
          <div className="mt-2 hidden border-t border-border pt-2 lg:block">
            <LogoutButton className="w-full" />
          </div>
        </nav>
      </aside>
      <div className="min-w-0">{forbidden ? <NoAccess /> : adminOnly ? <AdminOnlyPanel /> : children}</div>
    </div>
  );
}

function FrameWithPath(props: { me: MeDto | null; ready: boolean; children: ReactNode }) {
  return <Frame pathname={usePathname()} {...props} />;
}

/**
 * Admin frame. Verifies the session with GET /auth/me: 401 → /login?next=…; a student sees "You don't have access
 * to this page"; STAFF on an ADMIN-only page (see ADMIN_NAV) sees "Only administrators can open this page" and the
 * page is not rendered (no API calls). The API enforces the same rules (403), which pages show the same way.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const { status, me } = useSession("none");

  useEffect(() => {
    if (sessionStore.get().status === "authenticated") return;
    void loadSession().then((r) => {
      if (!r.me && r.unauthenticated) redirectToLogin();
    });
  }, []);

  const ready = status === "authenticated" && Boolean(me);

  return (
    <div className="bg-canvas print:bg-white">
      <Container className="py-6 sm:py-10 print:max-w-none print:p-0">
        <p className="mb-4 text-sm font-semibold tracking-wide text-brand-700 uppercase print:hidden">
          Admin Panel <span lang="hi" className="normal-case">· प्रशासन</span>
        </p>
        <Suspense
          fallback={
            <Frame pathname={null} me={me} ready={ready}>
              {children}
            </Frame>
          }
        >
          <FrameWithPath me={me} ready={ready}>
            {children}
          </FrameWithPath>
        </Suspense>
      </Container>
    </div>
  );
}
