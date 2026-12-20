"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";
import { MAIN_NAV, isActivePath } from "@/lib/nav";
import { HeaderAccount } from "./HeaderAccount";
import { Logo } from "./Logo";

interface NavListProps {
  pathname: string | null;
  onNavigate?: () => void;
  variant: "desktop" | "mobile";
}

function NavList({ pathname, onNavigate, variant }: NavListProps) {
  const mobile = variant === "mobile";
  return (
    <ul className={mobile ? "flex flex-col gap-1" : "flex items-center gap-0.5"}>
      {MAIN_NAV.map((item) => {
        const active = isActivePath(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onNavigate={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center rounded-md font-heading text-[0.9rem] font-medium whitespace-nowrap transition-colors duration-150",
                mobile ? "px-4 text-base" : "px-2",
                active ? "bg-brand-50 text-brand-700" : "text-navy-900 hover:bg-muted hover:text-brand-700",
              )}
            >
              {item.label}
              {mobile && item.labelHi ? (
                <span lang="hi" aria-hidden="true" className="ml-2 text-sm font-normal text-ink-soft">
                  {item.labelHi}
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Reads the URL for the active-link style. Kept inside <Suspense> so the shell can still prerender. */
function ActiveNavList(props: Omit<NavListProps, "pathname">) {
  const pathname = usePathname();
  return <NavList pathname={pathname} {...props} />;
}

function Nav(props: Omit<NavListProps, "pathname">) {
  return (
    <Suspense fallback={<NavList pathname={null} {...props} />}>
      <ActiveNavList {...props} />
    </Suspense>
  );
}

export function Header() {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  // Cache Components keeps routes mounted (hidden) via <Activity>; reset transient UI when hidden.
  useLayoutEffect(() => () => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    // Close if the viewport grows to desktop width while the menu is open.
    const mq = window.matchMedia?.("(min-width: 1280px)");
    const onMq = (e: MediaQueryListEvent) => e.matches && setOpen(false);
    document.addEventListener("keydown", onKey);
    mq?.addEventListener?.("change", onMq);
    return () => {
      document.removeEventListener("keydown", onKey);
      mq?.removeEventListener?.("change", onMq);
    };
  }, [open]);

  return (
    <header data-site-chrome="" className="sticky top-0 z-40 print:hidden border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/90">
      <Container className="flex min-h-18 items-center justify-between gap-3 py-2">
        <Logo />

        <nav aria-label="Main" className="hidden xl:block">
          <Nav variant="desktop" />
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <HeaderAccount variant="desktop" />
          </div>
          <button
            ref={buttonRef}
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-md text-navy-900 hover:bg-muted xl:hidden"
            aria-expanded={open}
            aria-controls={menuId}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name={open ? "close" : "menu"} size={24} />
          </button>
        </div>
      </Container>

      <div
        id={menuId}
        hidden={!open}
        className="animate-fade-in border-t border-border bg-surface shadow-raised xl:hidden"
      >
        <Container className="py-3">
          <nav aria-label="Mobile">
            <Nav variant="mobile" onNavigate={close} />
          </nav>
          <div className="mt-3 border-t border-border pt-3 sm:hidden">
            <HeaderAccount variant="mobile" onNavigate={close} />
          </div>
        </Container>
      </div>
    </header>
  );
}
