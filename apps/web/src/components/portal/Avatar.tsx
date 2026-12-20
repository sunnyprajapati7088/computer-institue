import Image from "next/image";
import { cn } from "@/lib/cn";

const initials = (name?: string) =>
  (name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "?";

/** Student photo (private, signed URL from the API) or initials. Fixed size, so nothing shifts while it loads. */
export function Avatar({ src, name, size = 40, className }: { src?: string; name?: string; size?: number; className?: string }) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-50 font-heading font-semibold text-brand-700 ring-1 ring-border", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {src ? (
        <Image src={src} alt={name ? `Photo of ${name}` : "Student photo"} width={size} height={size} unoptimized className="size-full object-cover" />
      ) : (
        <span aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}
