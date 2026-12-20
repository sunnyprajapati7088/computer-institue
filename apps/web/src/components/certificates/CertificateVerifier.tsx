"use client";

import { EXAM_RULES, SITE, certificateNoSchema, telLink, type CertificateVerifyDto } from "@vc/shared";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { SlowNotice } from "@/components/forms/SlowNotice";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiGet, isApiRequestError } from "@/lib/api";
import { formatPhone } from "@/lib/phone";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "result"; result: CertificateVerifyDto; certNo: string }
  | { kind: "error"; message: string };

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
};

/**
 * Certificate ID lookup → GET /certificates/verify/:certNo. Verifies `initialCertNo`, or the ID in the URL when `readUrl`
 * (QR codes link to ?id=<certNo>; ?certNo= is accepted too), on mount.
 */
export function CertificateVerifier({ initialCertNo = "", readUrl = false }: { initialCertNo?: string; readUrl?: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState(initialCertNo);
  const [inputError, setInputError] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [slow, setSlow] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const autoRan = useRef(false);

  const verify = useCallback(async (input: string, focusResult: boolean) => {
    const parsed = certificateNoSchema.safeParse(input);
    if (!parsed.success) {
      setInputError(parsed.error.issues[0]?.message ?? "Enter a valid Certificate ID");
      setState({ kind: "idle" });
      return;
    }
    const certNo = parsed.data;
    setValue(certNo);
    setInputError(null);
    setState({ kind: "loading" });
    try {
      const result = await apiGet<CertificateVerifyDto>(`/certificates/verify/${encodeURIComponent(certNo)}`, {
        onSlow: setSlow,
      });
      setState({ kind: "result", result, certNo });
    } catch (err) {
      if (isApiRequestError(err) && err.status === 404) {
        setState({ kind: "result", result: { status: "NOT_FOUND" }, certNo });
      } else if (isApiRequestError(err) && err.status === 422) {
        setInputError(err.fields?.certNo ?? err.message);
        setState({ kind: "idle" });
      } else {
        setState({ kind: "error", message: isApiRequestError(err) ? err.message : "Something went wrong. Please try again." });
      }
    } finally {
      setSlow(false);
      if (focusResult) requestAnimationFrame(() => resultRef.current?.focus());
    }
  }, []);

  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    // Keep anything typed before hydration (the input is server-rendered and usable before JS loads).
    const typed = (formRef.current?.elements.namedItem("certNo") as HTMLInputElement | null)?.value.trim() ?? "";
    // QR codes link to ?id=…; read it here rather than via useSearchParams + Suspense, which would
    // swap in a fresh form after load and lose typed input.
    const params = readUrl ? new URLSearchParams(window.location.search) : null;
    const fromUrl = (params?.get("id") ?? params?.get("certNo") ?? "").slice(0, 40).trim();
    const start = initialCertNo || fromUrl;
    if (typed && typed !== start) setValue(typed);
    else if (start) void verify(start, false);
  }, [initialCertNo, readUrl, verify]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (state.kind !== "loading") void verify(value, true);
  };

  return (
    <div className="space-y-6">
      <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-start" role="search" aria-label="Verify a certificate">
        <Field
          label="Certificate ID"
          labelHi="प्रमाणपत्र आईडी"
          hint="Printed on the certificate, e.g. VCS-2026-7K3QX9"
          error={inputError}
          className="flex-1"
        >
          <Input
            name="certNo"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="VCS-2026-XXXXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            className="font-heading tracking-wider uppercase"
          />
        </Field>
        <Button type="submit" size="lg" loading={state.kind === "loading"} className="sm:mt-7" leftIcon={<Icon name="shieldCheck" size={18} />}>
          Verify
        </Button>
      </form>
      <SlowNotice show={slow} />

      <div ref={resultRef} tabIndex={-1} aria-live="polite" className="focus:outline-none">
        {state.kind === "result" ? <ResultCard result={state.result} certNo={state.certNo} /> : null}
        {state.kind === "error" ? (
          <Alert tone="error" title="Could not verify right now">
            {state.message}
          </Alert>
        ) : null}
      </div>
    </div>
  );
}

function ResultCard({ result, certNo }: { result: CertificateVerifyDto; certNo: string }) {
  if (result.status === "VALID") {
    return (
      <section
        aria-label="Verification result"
        data-testid="verify-result"
        data-status="VALID"
        className="overflow-hidden rounded-xl border-2 border-success-700/40 bg-surface shadow-card"
      >
        <div className="flex items-center gap-3 bg-success-50 px-5 py-4 text-success-700">
          <Icon name="checkCircle" size={28} />
          <div>
            <p className="font-heading text-lg font-bold">Valid certificate</p>
            <p lang="hi" className="text-sm">
              यह प्रमाणपत्र मान्य है
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-[minmax(0,1fr)] gap-4 p-5 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
          {[
            ["Certificate ID", result.certNo],
            ["Student name", result.studentName],
            ["Course", result.courseName],
            ["Grade", result.grade],
            ["Issued on", formatDate(result.issuedOn)],
            ["Issued by", SITE.educationBrand],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-sm text-ink-soft">{k}</dt>
              <dd className="font-heading font-semibold break-words text-navy-900">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }
  if (result.status === "REVOKED") {
    return (
      <div data-testid="verify-result" data-status="REVOKED">
        <Alert tone="error" title="This certificate has been revoked and is not valid">
          <p>
            Certificate <strong>{result.certNo || certNo}</strong> was issued by {SITE.shortName} but was withdrawn by the institute.
            It is <strong>not valid</strong>.
          </p>
          <p lang="hi">यह प्रमाणपत्र रद्द कर दिया गया है और मान्य नहीं है।</p>
          <p>
            For details call <a className="font-semibold underline" href={telLink(SITE.phones[0])}>{formatPhone(SITE.phones[0])}</a>.
          </p>
        </Alert>
      </div>
    );
  }
  return (
    <div data-testid="verify-result" data-status="NOT_FOUND">
      <Alert tone="error" title="No certificate found">
        <p>
          We could not find a certificate with ID <strong>{certNo}</strong>. Please check the ID and try again.
        </p>
        <p>New certificates can be verified once they are released, {EXAM_RULES.certificateDelayDays} days after the exam result.</p>
        <p lang="hi">इस आईडी का कोई प्रमाणपत्र नहीं मिला।</p>
        <p>
          Still unsure? Call <a className="font-semibold underline" href={telLink(SITE.phones[0])}>{formatPhone(SITE.phones[0])}</a>.
        </p>
      </Alert>
    </div>
  );
}
