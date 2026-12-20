"use client";

import { SITE, formatINR, fullAddress, type AdmissionDetailDto } from "@vc/shared";
import Image from "next/image";
import { useState, type ReactNode } from "react";
import {
  ADMISSION_DECLARATION,
  ADMISSION_DECLARATION_HI,
  durationText,
  formatDate,
  formatDay,
  maskAadhaar,
} from "@/lib/admission";
import { cn } from "@/lib/cn";
import { GENDER_OPTIONS } from "@/lib/india";
import { formatPhone } from "@/lib/phone";
import { AdmissionStatusBadge } from "./AdmissionStatusBadge";

const GENDER_LABEL = Object.fromEntries(GENDER_OPTIONS.map((g) => [g.value, g.label])) as Record<string, string>;

/* Print sizes: the sheet is set in pt so one A4 page holds the whole form. */
const LABEL = "text-sm text-ink-soft print:text-[8.5pt]";

function Section({ title, titleHi, children, className, testId }: { title: string; titleHi?: string; children: ReactNode; className?: string; testId?: string }) {
  return (
    <section className={cn("mt-5 break-inside-avoid print:mt-3", className)} data-testid={testId}>
      <h3 className="mb-2 border-b border-navy-900/30 pb-1 font-heading text-base font-semibold text-navy-900 print:mb-1 print:text-[10.5pt]">
        {title}
        {titleHi ? (
          <span lang="hi" className="ml-1.5 text-sm font-normal text-ink-soft print:text-[9pt]">
            ({titleHi})
          </span>
        ) : null}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-x-2 border-b border-dotted border-border py-1.5 sm:flex-row print:flex-row print:py-[3pt]",
        wide && "sm:col-span-2 print:col-span-2",
      )}
    >
      <dt className={cn(LABEL, "shrink-0 sm:w-36 print:w-[30mm]")}>{label}</dt>
      <dd className="min-w-0 font-semibold break-words text-ink">{children || "—"}</dd>
    </div>
  );
}

/** Blank line to write on by hand, with a caption underneath. */
function WriteLine({ caption, captionHi, className }: { caption: string; captionHi?: string; className?: string }) {
  return (
    <div className={className}>
      <div className="h-10 border-b border-ink print:h-[10mm]" />
      <p className={cn(LABEL, "mt-1")}>
        {caption}
        {captionHi ? (
          <span lang="hi" className="ml-1">
            ({captionHi})
          </span>
        ) : null}
      </p>
    </div>
  );
}

/** Passport photo box (35 × 45 mm on paper). A missing or broken image leaves a clean empty "Photo" box to paste one in. */
function PhotoBox({ src, name }: { src?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const show = Boolean(src) && !failed;
  return (
    <div
      data-testid="photo-box"
      data-empty={show ? undefined : "true"}
      className={cn(
        "flex h-36 w-28 shrink-0 items-center justify-center overflow-hidden border-2 border-navy-900/70 bg-surface print:h-[45mm] print:w-[35mm]",
        !show && "border-dashed",
      )}
    >
      {show ? (
        <Image
          src={src!}
          alt={`Photo of ${name}`}
          width={140}
          height={180}
          unoptimized
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <span className="px-2 text-center text-sm text-ink-soft print:text-[9pt]">
          Photo
          <span className="block text-xs print:text-[7.5pt]">Paste a passport-size photo</span>
        </span>
      )}
    </div>
  );
}

function Signature({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  const show = Boolean(src) && !failed;
  return (
    <div data-testid="signature-box" data-empty={show ? undefined : "true"}>
      <div className="flex h-16 items-end border-b border-ink print:h-[16mm]">
        {show ? (
          <Image
            src={src!}
            alt="Signature of the student"
            width={240}
            height={64}
            unoptimized
            onError={() => setFailed(true)}
            className="h-14 w-auto max-w-full object-contain object-left-bottom print:h-[14mm]"
          />
        ) : null}
      </div>
      <p className={cn(LABEL, "mt-1")}>
        Signature of Student <span lang="hi">(छात्र के हस्ताक्षर)</span>
      </p>
    </div>
  );
}

/**
 * The printable A4 admission form (site123: Admission No, Reg No, photo, bank details for fees, declaration,
 * signatures, office-use box). Used by the student's print page and by the admin detail page.
 * On screen it is a responsive "sheet"; in print it fills the A4 page (see @page in globals.css).
 */
export function AdmissionPrintLayout({ admission, titleAs = "h1" }: { admission: AdmissionDetailDto; titleAs?: "h1" | "h2" }) {
  const a = admission;
  const s = a.student;
  const Title = titleAs;
  return (
    <article
      aria-labelledby="admission-form-title"
      data-testid="admission-sheet"
      className={cn(
        "mx-auto w-full max-w-[210mm] rounded-lg border border-border bg-surface p-4 text-ink shadow-card sm:p-8",
        "print:max-w-none print:rounded-none print:border-0 print:p-0 print:text-[10pt] print:leading-snug print:shadow-none",
      )}
    >
      {/* Institute header */}
      <header className="flex items-center gap-3 border-b-2 border-navy-900 pb-3 sm:gap-4 print:gap-4 print:pb-2">
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-md border-2 border-navy-900 font-heading text-lg font-bold text-navy-900 sm:size-16 sm:text-2xl print:size-[16mm] print:text-[18pt]"
        >
          VC
        </span>
        <div className="min-w-0 flex-1 text-center">
          <p className="font-heading text-lg leading-tight font-bold tracking-wide text-navy-900 sm:text-2xl print:text-[17pt]">{SITE.name}</p>
          <p lang="hi" className="text-sm text-ink-soft print:text-[9pt]">
            {SITE.nameHi}
          </p>
          <p className="text-xs font-semibold tracking-wide text-navy-800 sm:text-sm print:text-[8.5pt]">{SITE.educationBrand}</p>
          <p className="text-xs text-ink-soft sm:text-sm print:text-[8.5pt]">{fullAddress()}</p>
          <p className="text-xs text-ink-soft sm:text-sm print:text-[8.5pt]">
            Phone: {SITE.phones.map((p) => formatPhone(p)).join(", ")}
          </p>
        </div>
      </header>

      <Title id="admission-form-title" className="mt-4 text-center font-heading text-xl font-bold text-navy-900 sm:text-2xl print:mt-2 print:text-[14pt]">
        Admission Form{" "}
        <span lang="hi" className="font-semibold">
          (प्रवेश फॉर्म)
        </span>
      </Title>

      {/* Numbers + photo */}
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:gap-6 print:mt-2 print:gap-6">
        <dl className="min-w-0">
          <Row label="Admission No">
            <span className="tabular-nums" data-testid="admission-no">
              {a.admissionNo}
            </span>
          </Row>
          <Row label="Registration No">
            <span className="tabular-nums" data-testid="print-reg-no">
              {s.regNo}
            </span>
          </Row>
          <Row label="Date of Application">{formatDate(a.createdAt)}</Row>
          <Row label="Status">
            <AdmissionStatusBadge status={a.status} />
            {a.reviewedAt ? <span className={cn(LABEL, "ml-2 font-normal")}>on {formatDate(a.reviewedAt)}</span> : null}
          </Row>
          {a.remarks ? (
            <Row label={a.status === "REJECTED" ? "Reason" : "Remarks"}>
              <span className="font-normal whitespace-pre-line" data-testid="admission-remarks">
                {a.remarks}
              </span>
            </Row>
          ) : null}
        </dl>
        <PhotoBox src={s.photoUrl} name={s.fullName} />
      </div>

      <Section title="1. Personal Details" titleHi="व्यक्तिगत विवरण">
        <dl className="grid gap-x-6 sm:grid-cols-2 print:grid-cols-2">
          <Row label="Full Name">{s.fullName}</Row>
          <Row label="Father's Name">{s.fatherName}</Row>
          <Row label="Mother's Name">{s.motherName}</Row>
          <Row label="Date of Birth">{formatDay(s.dob)}</Row>
          <Row label="Gender">{GENDER_LABEL[s.gender] ?? s.gender}</Row>
          <Row label="Mobile">
            <span className="tabular-nums">{formatPhone(s.mobile)}</span>
          </Row>
          <Row label="Email">{s.email}</Row>
          <Row label="Aadhaar">
            <span className="tabular-nums" data-testid="print-aadhaar">
              {maskAadhaar(s.aadhaarMasked)}
            </span>
          </Row>
          <Row label="Address" wide>
            {s.address}
          </Row>
          <Row label="District">{s.district}</Row>
          <Row label="State">{s.state}</Row>
          <Row label="PIN Code">
            <span className="tabular-nums">{s.pincode}</span>
          </Row>
        </dl>
      </Section>

      <Section title="2. Course Details" titleHi="कोर्स विवरण">
        <dl className="grid gap-x-6 sm:grid-cols-2 print:grid-cols-2">
          <Row label="Course" wide>
            {a.course.name}
            {a.course.nameHi ? (
              <span lang="hi" className="ml-1.5 font-normal text-ink-soft">
                ({a.course.nameHi})
              </span>
            ) : null}
          </Row>
          <Row label="Duration">{durationText(a.course.durationMonths)}</Row>
          <Row label="Course Fee">
            <span className="tabular-nums" data-testid="print-fee">
              {formatINR(a.course.fee)}
            </span>
          </Row>
        </dl>
      </Section>

      <Section title="3. Educational Qualification" titleHi="शैक्षणिक योग्यता">
        <p className="min-h-10 rounded-sm border border-border p-2 whitespace-pre-line print:min-h-0 print:p-[4pt]" data-testid="print-qualification">
          {a.qualification}
        </p>
      </Section>

      <Section title="4. Fee Payment" titleHi="शुल्क भुगतान" testId="fee-payment">
        {a.bank ? (
          <div data-testid="bank-details">
            <p className={cn(LABEL, "mb-1")}>Pay the course fee to this account and write your Admission No as the payment reference.</p>
            <dl className="grid gap-x-6 sm:grid-cols-2 print:grid-cols-2">
              <Row label="Account Name">{a.bank.accountName}</Row>
              <Row label="Bank">{a.bank.bankName}</Row>
              <Row label="Account No">
                <span className="tabular-nums">{a.bank.accountNo}</span>
              </Row>
              <Row label="IFSC">
                <span className="tabular-nums">{a.bank.ifsc}</span>
              </Row>
              {a.bank.branch ? <Row label="Branch">{a.bank.branch}</Row> : null}
              {a.bank.upiId ? <Row label="UPI ID">{a.bank.upiId}</Row> : null}
            </dl>
          </div>
        ) : (
          <p className="font-semibold" data-testid="pay-at-office">
            Pay the fee at the institute office.{" "}
            <span lang="hi" className="font-normal text-ink-soft">
              (शुल्क संस्थान कार्यालय में जमा करें।)
            </span>
          </p>
        )}
      </Section>

      <Section title="Declaration" titleHi="घोषणा">
        <p className="text-sm print:text-[9pt]">{ADMISSION_DECLARATION}</p>
        <p lang="hi" className="mt-1 text-sm text-ink-soft print:text-[8.5pt]">
          {ADMISSION_DECLARATION_HI}
        </p>
        <div className="mt-4 grid gap-6 sm:grid-cols-2 print:mt-2 print:grid-cols-2">
          <WriteLine caption="Place & Date" captionHi="स्थान व दिनांक" />
          <Signature src={a.signatureUrl} />
        </div>
      </Section>

      <section
        aria-labelledby="office-use-title"
        data-testid="office-use"
        className="mt-6 break-inside-avoid rounded-sm border-2 border-navy-900/70 p-3 print:mt-3 print:p-[6pt]"
      >
        <h3 id="office-use-title" className="font-heading text-base font-semibold text-navy-900 print:text-[10pt]">
          For Office Use Only{" "}
          <span lang="hi" className="text-sm font-normal text-ink-soft print:text-[9pt]">
            (केवल कार्यालय उपयोग हेतु)
          </span>
        </h3>
        <div className="mt-1 grid gap-x-6 gap-y-1 sm:grid-cols-2 print:grid-cols-2">
          <WriteLine caption="Received by" />
          <WriteLine caption="Fee Receipt No" />
          <WriteLine caption="Date" />
          <WriteLine caption="Authorised Signature & Seal" />
        </div>
      </section>
    </article>
  );
}
