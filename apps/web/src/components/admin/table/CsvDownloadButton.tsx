"use client";

import { useState } from "react";
import { redirectToLogin } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { apiUrl, toApiError, type ApiOptions } from "@/lib/api";

export interface CsvDownloadButtonProps {
  /** API path, e.g. "/admin/students/export.csv". */
  path: string;
  /** Same filters as the list (undefined / "" values are skipped). */
  query?: ApiOptions["query"];
  /** Saved file name, e.g. "students.csv". */
  filename: string;
  label?: string;
}

/**
 * Downloads a CSV export (GET, session cookie, no CSRF needed). The file is fetched first so errors (403 for
 * STAFF, 401 expired session) are shown on the page instead of being saved as a file.
 * Render it only for ADMIN (the exports are ADMIN-only).
 */
export function CsvDownloadButton({ path, query, filename, label = "Download CSV" }: CsvDownloadButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const clean = query ? Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined && v !== "")) : undefined;
      const res = await fetch(apiUrl(path, clean), { credentials: "include", headers: { Accept: "text/csv" } });
      if (!res.ok) {
        const err = await toApiError(res);
        if (err.status === 401) return redirectToLogin();
        setError(err.status === 403 ? "Only administrators can download this file." : err.message);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("Could not download the file. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="outline" onClick={download} loading={busy} leftIcon={<Icon name="fileText" size={16} />} data-testid="csv-download">
        {busy ? "Preparing…" : label}
      </Button>
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
