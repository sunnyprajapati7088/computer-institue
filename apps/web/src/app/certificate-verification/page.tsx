import type { Metadata } from "next";
import { EXAM_RULES, SITE } from "@vc/shared";
import { CertificateVerifier } from "@/components/certificates/CertificateVerifier";
import { PageHero } from "@/components/site/PageHero";
import { Section } from "@/components/site/Section";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Certificate Verification",
  description: `Verify a ${SITE.educationBrand} certificate online: enter the Certificate ID (VCS-2026-XXXXXX) or scan the QR code.`,
  path: "/certificate-verification",
});

export default function CertificateVerificationPage() {
  return (
    <>
      <PageHero
        title="Certificate Verification"
        titleHi="प्रमाणपत्र सत्यापन"
        breadcrumbs={[{ label: "Certificate Verification" }]}
        intro="Enter a Certificate ID (e.g. VCS-2026-XXXXXX) or scan the QR code on the certificate to confirm it is genuine."
      />
      <Section tone="surface">
        <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Card padding="lg">
            <h2 className="mb-5 text-xl font-bold">Verify a Certificate</h2>
            <CertificateVerifier readUrl />
          </Card>
          <aside className="space-y-4 text-ink-soft">
            <h2 className="text-lg font-semibold">How it works</h2>
            <ul className="space-y-3">
              {[
                "Every certificate has a unique Certificate ID and a QR code.",
                "Scan the QR code with your phone's camera app: it opens this page and checks the ID automatically. No app or in-page scanner is needed.",
                "A valid result shows the student name, course, grade and issue date.",
                "A revoked certificate is shown as revoked and is not valid.",
                `New certificates can be verified once released, ${EXAM_RULES.certificateDelayDays} days after the exam result.`,
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <Icon name="checkCircle" size={18} className="mt-1 shrink-0 text-success-700" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </Section>
    </>
  );
}
