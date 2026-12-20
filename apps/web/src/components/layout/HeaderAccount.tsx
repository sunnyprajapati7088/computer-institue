"use client";

import Link from "next/link";
import { Avatar } from "@/components/portal/Avatar";
import { LogoutButton } from "@/components/portal/LogoutButton";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { isStaffRole } from "@/lib/admission";
import { useSession } from "@/lib/session";

/**
 * Register / Login, or (when signed in) the student's photo + name → Dashboard, and Logout.
 * The server always renders Register / Login (pages stay static); the signed-in state is read client-side from
 * GET /auth/me. The desktop slot has a fixed width so the swap never shifts the header.
 */
export function HeaderAccount({ variant, onNavigate }: { variant: "desktop" | "mobile"; onNavigate?: () => void }) {
  const { status, me } = useSession("hint");
  const desktop = variant === "desktop";

  if (status === "authenticated" && me) {
    const name = me.fullName ?? me.email;
    const first = name.split(/\s+/)[0];
    // Staff go to the admin area instead of the student dashboard.
    const staff = isStaffRole(me.role);
    const home = staff ? "/admin" : "/dashboard";
    const homeLabel = staff ? "Admin" : "Dashboard";
    return desktop ? (
      <div className="flex w-60 items-center justify-end gap-1" data-testid="header-account">
        <Link
          href={home}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 hover:bg-muted"
          title={`${homeLabel}: ${name}`}
        >
          <Avatar src={me.photoUrl} name={name} size={32} />
          <span className="min-w-0 leading-tight">
            <span className="block max-w-24 truncate font-heading text-sm font-semibold text-navy-900">{first}</span>
            <span className="block text-xs text-brand-700">{homeLabel}</span>
          </span>
        </Link>
        <LogoutButton className="px-2" />
      </div>
    ) : (
      <div className="grid grid-cols-2 gap-2" data-testid="header-account">
        <Button href={home} variant="accent" fullWidth onNavigate={onNavigate} leftIcon={<Avatar src={me.photoUrl} name={name} size={24} />}>
          {homeLabel}
        </Button>
        <LogoutButton className="justify-center border-2 border-danger-600/40" onDone={onNavigate} />
      </div>
    );
  }

  if (status === "loading") {
    return desktop ? (
      <div className="flex w-60 items-center justify-end gap-2" aria-hidden="true">
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="h-8 w-36" />
      </div>
    ) : (
      <div className="grid grid-cols-2 gap-2" aria-hidden="true">
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
      </div>
    );
  }

  return desktop ? (
    <div className="flex w-60 items-center justify-end gap-2">
      <Button href="/register" variant="accent" size="sm">
        Register
      </Button>
      <Button href="/login" variant="outline" size="sm" leftIcon={<Icon name="logIn" size={16} />}>
        Login
      </Button>
    </div>
  ) : (
    <div className="grid grid-cols-2 gap-2">
      <Button href="/register" variant="accent" fullWidth onNavigate={onNavigate}>
        Register
      </Button>
      <Button href="/login" variant="outline" fullWidth onNavigate={onNavigate}>
        Login
      </Button>
    </div>
  );
}
