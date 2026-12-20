"use client";

import type { CertificateDetailDto, OkResponse } from "@vc/shared";
import Link from "next/link";
import { useRef, useState } from "react";
import { PortalError } from "@/components/portal/PortalError";
import { isUnauthenticated, redirectToLogin, usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert, type AlertTone } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiRequestError, DEFAULT_TIMEOUT_MS, apiPost, apiUrl, isApiRequestError, toApiError } from "@/lib/api";
import { pdfFileName, waitText } from "@/lib/certificate";
import { CertificateSheet } from "./CertificateSheet";

/** Placeholder with the certificate's landscape shape. */
export function CertificateSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[297mm] space-y-4 rounded-lg border border-border bg-surface p-6 shadow-card sm:p-10" aria-hidden="true">
      <Skeleton className="mx-auto h-8 w-2/3" />
      <Skeleton className="mx-auto h-10 w-1/2" />
      <Skeleton className="mx-auto h-6 w-1/3" />
      <Skeleton className="mx-auto h-9 w-1/2" />
      <Skeleton className="mx-auto h-6 w-3/4" />
      <div className="flex justify-between gap-4 pt-6">
        <Skeleton className="h-16 w-40" />
        <Skeleton className="size-28" />
        <Skeleton className="h-16 w-40" />
      </div>
    </div>
  );
}

type Busy = "download" | "email" | null;
type Notice = { tone: AlertTone; title?: string; text: string };

/** Network-level failures of a plain fetch → the same friendly errors as api(). */
async function fetchPdf(path: string): Promise<Blob> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), DEFAULT_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetch(apiUrl(path), { credentials: "include", headers: { Accept: "application/pdf" }, signal: ctrl.signal });
    } catch {
      throw ctrl.signal.aborted
        ? new ApiRequestError(0, "TIMEOUT", "The server is taking too long to respond. Please try again in a minute.")
        : new ApiRequestError(0, "NETWORK", "Could not reach the server. Please check your internet connection and try again.");
    }
    if (!res.ok) throw await toApiError(res);
    return await res.blob();
  } finally {
    clearTimeout(timer);
  }
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** CSS for this page only: print the certificate on A4 landscape (globals.css keeps A4 portrait for the admission form). */
const LANDSCAPE_PAGE = "@page { size: A4 landscape; margin: 8mm; }";

/**
 * /dashboard/certificates/[id]: GET /me/certificates/:id → the certificate (on screen + print) with
 * Print / Save as PDF, Download PDF (GET …/pdf) and Email me (POST …/email).
 * 403 (pending / revoked) shows the server's message; 404 "Certificate not found".
 */
export function CertificateView({ id }: { id: string }) {
  const base = `/me/certificates/${encodeURIComponent(id)}`;
  const { data, error, errorStatus, reload } = usePortalQuery<CertificateDetailDto>(base);
  const [busy, setBusy] = useState<Busy>(null);
  const busyRef = useRef<Busy>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const back = (
    <Link
      href="/dashboard/certificates"
      className="inline-flex min-h-11 items-center gap-1 font-heading text-sm font-semibold text-brand-700 hover:underline print:hidden"
    >
      <Icon name="chevronLeft" size={16} />
      My Certificates
    </Link>
  );

  if (errorStatus === 404) {
    return (
      <div className="space-y-4">
        {back}
        <Alert tone="error" title="Certificate not found">
          This certificate does not exist or does not belong to your account.
        </Alert>
      </div>
    );
  }
  if (errorStatus === 403 && error) {
    return (
      <div className="space-y-4" data-testid="certificate-unavailable">
        {back}
        <Alert tone="warning" title="This certificate is not available">
          {error}
        </Alert>
        <Button href="/dashboard/certificates" variant="outline">
          Back to My Certificates
        </Button>
      </div>
    );
  }
  if (error) return <PortalError message={error} onRetry={reload} />;

  /** One action at a time: buttons are disabled while busy, and the ref blocks double clicks before React re-renders. */
  async function run(kind: Exclude<Busy, null>, action: () => Promise<Notice>) {
    if (busyRef.current) return;
    busyRef.current = kind;
    setBusy(kind);
    setNotice(null);
    try {
      setNotice(await action());
    } catch (err) {
      if (isUnauthenticated(err)) return redirectToLogin();
      setNotice(errorNotice(kind, err));
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  }

  const download = () =>
    run("download", async () => {
      const blob = await fetchPdf(`${base}/pdf`);
      saveBlob(blob, pdfFileName(data?.certNo ?? "certificate"));
      return { tone: "success", text: "Your certificate PDF has been downloaded." };
    });

  const email = () =>
    run("email", async () => {
      await apiPost<OkResponse>(`${base}/email`);
      return { tone: "success", text: "Sent to your email address." };
    });

  return (
    <div className="space-y-5 print:space-y-0">
      {data ? <style>{LANDSCAPE_PAGE}</style> : null}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">{back}</div>

      {data ? (
        <div className="flex flex-wrap gap-3 print:hidden" role="group" aria-label="Certificate actions">
          <Button
            variant="primary"
            leftIcon={<Icon name="fileText" size={18} />}
            onClick={() => window.print()}
            disabled={busy !== null}
            data-testid="print-certificate"
          >
            Print / Save as PDF
          </Button>
          <Button
            variant="outline"
            leftIcon={<Icon name="upload" size={18} className="rotate-180" />}
            onClick={download}
            loading={busy === "download"}
            disabled={busy !== null}
            data-testid="download-pdf"
          >
            {busy === "download" ? "Preparing PDF…" : "Download PDF"}
          </Button>
          <Button
            variant="outline"
            leftIcon={<Icon name="mail" size={18} />}
            onClick={email}
            loading={busy === "email"}
            disabled={busy !== null}
            data-testid="email-certificate"
          >
            {busy === "email" ? "Sending…" : "Email me"}
          </Button>
        </div>
      ) : null}

      <div className="print:hidden" data-testid="certificate-notice">
        {notice ? (
          <Alert tone={notice.tone} title={notice.title}>
            {notice.text}
          </Alert>
        ) : null}
      </div>

      <div aria-busy={!data || undefined}>{data ? <CertificateSheet cert={data} /> : <CertificateSkeleton />}</div>

      {data ? (
        <p className="text-center text-sm text-ink-soft print:hidden">
          Tip: in the print dialog choose A4, landscape, and turn off “Headers and footers”. “Print / Save as PDF” works for every
          certificate, including names in Hindi.
        </p>
      ) : null}
    </div>
  );
}

function errorNotice(kind: Exclude<Busy, null>, err: unknown): Notice {
  if (!isApiRequestError(err)) {
    return { tone: "error", text: kind === "download" ? "Could not download the PDF. Please try again." : "Could not send the email. Please try again." };
  }
  if (err.status === 409) {
    // The PDF font cannot draw a field (e.g. a Hindi name): the server tells the student to use Print / Save as PDF.
    return { tone: "warning", title: "Please use Print / Save as PDF", text: err.message };
  }
  if (err.status === 429) {
    const wait = waitText(err.retryAfterSec);
    return { tone: "warning", title: "Please wait", text: wait ? `${err.message} You can try again in ${wait}.` : err.message };
  }
  if (err.status === 403) return { tone: "warning", title: "This certificate is not available", text: err.message };
  return { tone: "error", text: err.message };
}
