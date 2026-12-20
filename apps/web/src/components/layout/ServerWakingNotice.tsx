"use client";

import { Spinner } from "@/components/ui/Spinner";
import { useServerWaking } from "@/lib/useServerWaking";

/** Global polite notice shown while an API request is slow (free-tier API cold start). */
export function ServerWakingNotice() {
  const waking = useServerWaking();
  return (
    <div aria-live="polite" className="print:hidden pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4">
      {waking ? (
        <p className="pointer-events-auto flex animate-fade-in items-center gap-3 rounded-full bg-navy-900 px-4 py-2 text-sm text-white shadow-raised">
          <Spinner size={18} label={null} />
          Waking up the server… this can take up to a minute.
          <span lang="hi" className="hidden sm:inline">
            कृपया प्रतीक्षा करें
          </span>
        </p>
      ) : null}
    </div>
  );
}
