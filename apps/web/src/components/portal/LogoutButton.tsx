"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";
import { hardNavigate } from "@/lib/navigation";
import { logout } from "@/lib/session";

/** POST /auth/logout, forget the local session, then a full load of the home page (clears all client caches). */
export function LogoutButton({ className, onDone }: { className?: string; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={async () => {
        setBusy(true);
        await logout();
        onDone?.();
        hardNavigate("/");
      }}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-md px-3 font-heading text-sm font-semibold text-danger-700 hover:bg-danger-50 disabled:opacity-60",
        className,
      )}
    >
      {busy ? <Spinner size={16} label={null} /> : <Icon name="logOut" size={18} />}
      {busy ? "Logging out…" : "Log out"}
    </button>
  );
}
