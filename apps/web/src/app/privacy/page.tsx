import type { Metadata } from "next";
import { SITE } from "@vc/shared";
import { LegalPage } from "@/components/site/LegalPage";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description: `How ${SITE.name} collects, uses and protects your personal information for admissions, exams, certificates, Janseva services, stamp orders and enquiries.`,
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      titleHi="गोपनीयता नीति"
      intro={`This policy explains what information ${SITE.name} collects through this website and how we use it.`}
      sections={[
        {
          title: "Information We Collect",
          body: (
            <>
              <p>
                We collect the details you submit when you register as a student, apply for admission, place a stamp order or send an
                enquiry — such as your name, parents&apos; names, date of birth, gender, mobile number, email and address.
              </p>
              <p>Photos, signatures and reference images are collected only when you choose to upload them.</p>
              <p>
                If you give your Aadhaar number during registration (with your consent), only the last 4 digits are ever shown on screen
                or on printed forms.
              </p>
            </>
          ),
        },
        {
          title: "How We Use Your Information",
          body: (
            <ul>
              <li>To provide our services: admissions, courses and exams, certificates, Janseva Kendra work and stamp orders.</li>
              <li>To reply to your enquiries by phone, WhatsApp or email.</li>
              <li>To send verification codes and service confirmations by email.</li>
            </ul>
          ),
        },
        {
          title: "Information Sharing",
          body: (
            <>
              <p>We do not sell your personal information.</p>
              <p>
                For Janseva Kendra services, we share your details with the government portal or department only when this is needed for
                the service you asked for.
              </p>
              <p>Anyone with a Certificate ID can verify that certificate: the result shows the student name, course, grade and issue date.</p>
            </>
          ),
        },
        {
          title: "Cookies",
          body: (
            <p>
              This website uses only essential cookies — to keep you signed in to the student portal and to protect forms against misuse.
              We do not use advertising cookies.
            </p>
          ),
        },
        {
          title: "Data Security",
          body: (
            <>
              <p>Student accounts are protected by a password and email-based verification codes.</p>
              <p>Please keep access to your email safe, because login and reset codes are sent there.</p>
            </>
          ),
        },
        {
          title: "Your Choices",
          body: (
            <p>
              You can ask us to correct your records at any time — visit the centre or call us on {SITE.phones[0]}.
            </p>
          ),
        },
      ]}
    />
  );
}
