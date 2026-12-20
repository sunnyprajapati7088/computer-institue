import { Spinner } from "@/components/ui/Spinner";

/** Inline "server is waking up" note next to a submit button (Render free tier cold start). */
export function SlowNotice({ show }: { show: boolean }) {
  return (
    <p aria-live="polite" className="text-sm text-ink-soft">
      {show ? (
        <span className="inline-flex items-center gap-2">
          <Spinner size={16} label={null} />
          Waking up the server… this can take up to a minute. Please keep this page open.
        </span>
      ) : null}
    </p>
  );
}
