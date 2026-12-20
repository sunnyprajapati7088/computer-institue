import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { prefetchFor } from "@/lib/nav";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "accent" | "outline" | "ghost-on-dark" | "whatsapp" | "success" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-md font-heading font-semibold whitespace-nowrap " +
  "transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-out " +
  "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-brand-600 text-white shadow-card hover:bg-brand-700",
  accent: "bg-accent-400 text-navy-950 shadow-card hover:bg-accent-500",
  outline: "border-2 border-brand-600 bg-surface text-brand-700 hover:bg-brand-50",
  "ghost-on-dark": "border-2 border-white/60 bg-transparent text-white hover:border-white hover:bg-white/10",
  whatsapp: "bg-whatsapp-700 text-white shadow-card hover:bg-whatsapp-800",
  // Confirm buttons for decisions (approve / reject). White text: 5.9:1 and 6.6:1.
  success: "bg-success-700 text-white shadow-card hover:bg-[#055c38]",
  danger: "bg-danger-700 text-white shadow-card hover:bg-[#912018]",
};

// All sizes keep a 44px minimum touch target.
const sizes: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3.5 text-sm",
  md: "min-h-11 px-5 text-[0.95rem]",
  lg: "min-h-12 px-6 text-base",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth,
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; className?: string } = {}) {
  return cn(base, variants[variant], sizes[size], fullWidth && "w-full", className);
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  children: ReactNode;
}

export type ButtonAsButtonProps = CommonProps &
  ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined; loading?: boolean };

export type ButtonAsLinkProps = CommonProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    href: string;
    loading?: never;
    /** Next <Link> onNavigate (internal links only), e.g. to close a menu. */
    onNavigate?: () => void;
    /** Next <Link> prefetch (internal links only). Use false for routes that are not built yet. */
    prefetch?: boolean | null;
  };

export type ButtonProps = ButtonAsButtonProps | ButtonAsLinkProps;

const isInternal = (href: string) => href.startsWith("/") && !href.startsWith("//");

/** Button that renders a <button>, a Next <Link> (internal href) or an <a> (tel:, wa.me, external). */
export function Button(props: ButtonProps) {
  const { variant, size, fullWidth, leftIcon, rightIcon, children, className, ...rest } = props;
  const classes = buttonClasses({ variant, size, fullWidth, className });

  if (rest.href !== undefined) {
    const { href, onNavigate, prefetch, ...anchorProps } = rest as ButtonAsLinkProps;
    const content = (
      <>
        {leftIcon}
        {children}
        {rightIcon}
      </>
    );
    if (isInternal(href)) {
      return (
        <Link href={href} className={classes} onNavigate={onNavigate} prefetch={prefetch === undefined ? prefetchFor(href) : prefetch} {...anchorProps}>
          {content}
        </Link>
      );
    }
    const external = /^https?:/.test(href);
    return (
      <a
        href={href}
        className={classes}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        {...anchorProps}
      >
        {content}
      </a>
    );
  }

  const { loading, disabled, type = "button", ...buttonProps } = rest as ButtonAsButtonProps;
  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...buttonProps}
    >
      {loading ? <Spinner size={18} label={null} /> : leftIcon}
      {children}
      {rightIcon}
    </button>
  );
}
