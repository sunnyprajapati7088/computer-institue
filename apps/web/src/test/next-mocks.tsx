import type { AnchorHTMLAttributes, ReactNode } from "react";

/** Minimal next/link stand-in: renders <a> and calls onNavigate on a plain left click (like SPA navigation). */
export function MockLink({
  href,
  onNavigate,
  children,
  onClick,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  prefetch,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  onNavigate?: () => void;
  prefetch?: unknown;
  children?: ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={(e) => {
        onClick?.(e);
        e.preventDefault();
        onNavigate?.();
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

/** next/image stand-in: plain <img> (drops Next-only props). */
export function MockImage(props: import("react").ImgHTMLAttributes<HTMLImageElement> & { unoptimized?: boolean }) {
  const { unoptimized, ...rest } = props;
  void unoptimized;
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img {...rest} />;
}
