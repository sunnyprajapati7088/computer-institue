"use client";

import { SITE, fullAddress, type CertificateDetailDto } from "@vc/shared";
import Image from "next/image";
import { useState } from "react";
import { durationText, formatDay } from "@/lib/admission";
import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/exam";
import { CertificateQr } from "./CertificateQr";

function Photo({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div
      data-testid="certificate-photo"
      className="h-28 w-22 shrink-0 overflow-hidden border-2 border-navy-900/70 bg-surface sm:h-32 sm:w-26 print:h-[38mm] print:w-[30mm]"
    >
      <Image src={src} alt={`Photo of ${name}`} width={120} height={150} unoptimized onError={() => setFailed(true)} className="size-full object-cover" />
    </div>
  );
}

function Detail({ label, value, testId }: { label: string; value: React.ReactNode; testId?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-soft print:text-[8pt]">{label}</dt>
      <dd className="font-heading font-semibold break-words text-navy-900 tabular-nums print:text-[10.5pt]" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

/**
 * The certificate itself: on screen a responsive sheet, in print one A4 landscape page
 * (named page "certificate" in globals.css + a scoped @page rule while this page is open; the admission form stays portrait).
 * Hindi is fine here: the browser prints any script (the server PDF is English-only).
 */
export function CertificateSheet({ cert }: { cert: CertificateDetailDto }) {
  const s = cert.student;
  const c = cert.course;
  return (
    <article
      aria-labelledby="certificate-title"
      data-testid="certificate-view"
      data-cert-no={cert.certNo}
      className={cn(
        "certificate-sheet print-exact mx-auto w-full max-w-[297mm] rounded-lg bg-surface p-2 text-ink shadow-card sm:p-3",
        "print:h-[192mm] print:max-w-none print:overflow-hidden print:rounded-none print:p-0 print:shadow-none",
      )}
    >
      {/* Double frame */}
      <div className="flex h-full flex-col border-4 border-double border-navy-900 p-1 print:border-[5px]">
        <div className="relative flex h-full flex-col border border-accent-600 px-4 py-5 sm:px-8 sm:py-7 print:px-[12mm] print:py-[7mm]">
          {/* Institute */}
          <header className="flex items-center gap-3 sm:gap-4">
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-md border-2 border-navy-900 font-heading text-lg font-bold text-navy-900 sm:size-16 sm:text-2xl print:size-[16mm] print:text-[18pt]"
            >
              VC
            </span>
            <div className="min-w-0 flex-1 text-center">
              <p className="font-heading text-lg leading-tight font-bold tracking-wide text-navy-900 sm:text-2xl print:text-[20pt]">{SITE.name}</p>
              <p lang="hi" className="text-sm text-ink-soft print:text-[10pt]">
                {SITE.nameHi}
              </p>
              <p className="text-xs font-semibold tracking-wide text-navy-800 sm:text-sm print:text-[9pt]">{SITE.educationBrand}</p>
              <p className="text-xs text-ink-soft print:text-[8pt]">{fullAddress()}</p>
            </div>
            <span aria-hidden="true" className="hidden size-12 shrink-0 sm:block sm:size-16 print:block print:size-[16mm]" />
          </header>

          <div className="mt-4 text-center sm:mt-5 print:mt-[4mm]">
            <h1 id="certificate-title" className="font-heading text-2xl font-bold tracking-wide text-navy-900 uppercase sm:text-4xl print:text-[26pt]">
              Certificate of Completion
            </h1>
            <p lang="hi" className="font-heading text-lg font-semibold text-accent-700 sm:text-xl print:text-[15pt]">
              प्रमाण पत्र
            </p>
          </div>

          {/* Body */}
          <div className="mt-4 flex flex-col-reverse items-center gap-4 sm:flex-row sm:items-start sm:gap-6 print:mt-[4mm] print:flex-row print:items-start print:gap-[8mm]">
            <div className="min-w-0 flex-1 text-center text-base leading-relaxed sm:text-lg print:text-[13pt] print:leading-normal">
              <p>This is to certify that</p>
              <p className="my-1 font-heading text-2xl font-bold break-words text-navy-900 sm:text-3xl print:text-[22pt]" data-testid="certificate-student-name">
                {s.fullName}
              </p>
              <p>
                son / daughter of <strong className="text-navy-900" data-testid="certificate-father-name">{s.fatherName}</strong>, Registration No{" "}
                <strong className="text-navy-900 tabular-nums" data-testid="certificate-reg-no">
                  {s.regNo}
                </strong>
                , has successfully completed the course
              </p>
              <p className="my-1 font-heading text-xl font-bold break-words text-navy-900 sm:text-2xl print:text-[17pt]" data-testid="certificate-course">
                {c.name}
                {c.nameHi ? (
                  <span lang="hi" className="ml-2 font-semibold text-ink-soft">
                    ({c.nameHi})
                  </span>
                ) : null}
              </p>
              <p>
                of <strong className="text-navy-900">{durationText(c.durationMonths)}</strong> duration and passed the final examination with
                marks <strong className="text-navy-900 tabular-nums" data-testid="certificate-marks">{cert.marks}</strong> (
                <span className="tabular-nums" data-testid="certificate-percent">
                  {formatPercent(cert.percent)}
                </span>
                ), Grade <strong className="text-navy-900" data-testid="certificate-grade">{cert.grade}</strong>.
              </p>
            </div>
            {s.photoUrl ? <Photo src={s.photoUrl} name={s.fullName} /> : null}
          </div>

          {/* Footer: details, QR, seal, signature */}
          <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-end gap-5 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[minmax(0,1.2fr)_auto_auto_minmax(0,1fr)] print:mt-auto print:grid-cols-[minmax(0,1.2fr)_auto_auto_minmax(0,1fr)] print:gap-[8mm]">
            <dl className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-3 lg:grid-cols-[minmax(0,1fr)] print:grid-cols-[minmax(0,1fr)] print:gap-[2mm]">
              <Detail label="Certificate ID" value={cert.certNo} testId="certificate-id" />
              <Detail label="Date of issue" value={formatDay(cert.issuedOn)} testId="certificate-issued-on" />
              <Detail label="Duration" value={durationText(c.durationMonths)} />
            </dl>

            <figure className="flex flex-col items-center gap-1 justify-self-center">
              <CertificateQr value={cert.verifyUrl} certNo={cert.certNo} className="size-28 print:size-[30mm]" />
              <figcaption className="max-w-[14rem] text-center text-[11px] leading-tight break-all text-ink-soft print:max-w-[45mm] print:text-[7pt]">
                Scan to verify:{" "}
                <span data-testid="certificate-verify-url" className="text-ink">
                  {cert.verifyUrl}
                </span>
              </figcaption>
            </figure>

            <div
              aria-label="Institute seal"
              role="img"
              data-testid="certificate-seal"
              className="flex size-24 items-center justify-center justify-self-center rounded-full border-2 border-dashed border-navy-900/60 text-center text-[10px] leading-tight font-semibold text-navy-900/70 uppercase print:size-[26mm] print:text-[7pt]"
            >
              Seal of
              <br />
              the institute
            </div>

            <div className="text-center sm:col-span-2 lg:col-span-1 print:col-span-1">
              <div className="mx-auto h-10 w-48 max-w-full border-b border-ink print:h-[12mm] print:w-[55mm]" />
              <p className="mt-1 font-heading text-sm font-semibold text-navy-900 print:text-[10pt]" data-testid="certificate-signatory">
                Authorised Signatory
              </p>
              <p className="text-xs text-ink-soft print:text-[8pt]">{SITE.educationBrand}</p>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
