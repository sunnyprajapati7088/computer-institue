import type { Metadata } from "next";
import { EXAM_RULES, SITE } from "@vc/shared";
import { LegalPage } from "@/components/site/LegalPage";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Terms & Conditions",
  description: `Terms for computer education, Janseva Kendra services, custom stamps and student accounts at ${SITE.name}.`,
  path: "/terms",
});

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms & Conditions"
      titleHi="नियम एवं शर्तें"
      intro={`By using this website or our services you agree to the following terms of ${SITE.name}.`}
      sections={[
        {
          title: "Computer Education",
          body: (
            <ul>
              <li>Admission is confirmed only after the institute approves your application.</li>
              <li>Course duration, fees and syllabus may change; we will inform you before any change.</li>
              <li>
                A certificate is issued only after you take and pass the online exam for your course (pass mark {EXAM_RULES.passPercent}%).
              </li>
            </ul>
          ),
        },
        {
          title: "Janseva Kendra Services",
          body: (
            <ul>
              <li>All services are subject to official eligibility rules and government portal requirements.</li>
              <li>Approval, rejection and processing timelines rest with the concerned government department.</li>
              <li>
                This website belongs to a private service centre and is <strong>not an official government website</strong>.
              </li>
            </ul>
          ),
        },
        {
          title: "Custom Stamps",
          body: (
            <ul>
              <li>Stamps are made with the exact text and size you provide.</li>
              <li>Please check spelling carefully before confirming your order.</li>
              <li>Stamps that have been made cannot be returned unless they are defective.</li>
            </ul>
          ),
        },
        {
          title: "Student Accounts",
          body: (
            <ul>
              <li>You are responsible for the accuracy of the details you submit and for keeping your registered email secure.</li>
              <li>Certificates and results are issued using the details on record.</li>
            </ul>
          ),
        },
      ]}
    />
  );
}
