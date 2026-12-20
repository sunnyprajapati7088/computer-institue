import type { Metadata } from "next";
import { SITE, fullAddress, telLink } from "@vc/shared";
import { EnquiryForm } from "@/components/forms/EnquiryForm";
import { PageHero } from "@/components/site/PageHero";
import { Section } from "@/components/site/Section";
import { JsonLd } from "@/components/seo/JsonLd";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon, type IconName } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { mapsLinkFor, waLink } from "@/lib/contact";
import { formatPhone } from "@/lib/phone";
import { localBusinessJsonLd, pageMetadata } from "@/lib/seo";
import { getContactInfo } from "@/lib/server-data";

export const metadata: Metadata = pageMetadata({
  title: "Contact Us",
  description: `Contact ${SITE.name}: ${fullAddress()}. Call ${SITE.phones.join(" / ")} or WhatsApp. ${SITE.hoursLong}. Send an enquiry online.`,
  path: "/contact",
});

function InfoRow({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4">
      <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700">
        <Icon name={icon} size={22} />
      </span>
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <div className="text-ink-soft">{children}</div>
      </div>
    </div>
  );
}

/** Metadata and JSON-LD stay on SITE (SEO); the visible phone, address and hours follow the admin's settings. */
export default async function ContactPage() {
  const contact = await getContactInfo();
  return (
    <>
      <JsonLd data={localBusinessJsonLd()} />
      <PageHero
        title="Contact Us"
        titleHi="हमसे संपर्क करें — कॉल, व्हाट्सएप या फॉर्म"
        breadcrumbs={[{ label: "Contact Us" }]}
        intro="Walk in during working hours, or reach us by phone or WhatsApp for computer education, Janseva Kendra services and custom stamp orders."
      />

      <Section tone="surface">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div className="space-y-6">
            <h2 className="text-2xl font-bold">Get in Touch</h2>
            <address className="space-y-6 not-italic">
              <InfoRow icon="mapPin" title="Address">
                <p>{contact.fullAddress}</p>
                <a href={mapsLinkFor(contact.fullAddress)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand-700 hover:underline">
                  Open in Google Maps <Icon name="externalLink" size={14} />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </InfoRow>
              <InfoRow icon="phone" title="Phone">
                <ul>
                  {contact.phones.map((p) => (
                    <li key={p}>
                      <a href={telLink(p)} className="inline-flex min-h-11 items-center font-semibold text-navy-900 hover:text-brand-700">
                        {formatPhone(p)}
                      </a>
                    </li>
                  ))}
                </ul>
              </InfoRow>
              <InfoRow icon="clock" title="Working Hours">
                <p>{contact.hoursLong}</p>
              </InfoRow>
            </address>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
              {contact.phones.map((p) => (
                <Button key={p} href={telLink(p)} variant="outline" leftIcon={<Icon name="phone" size={18} />}>
                  Call {p}
                </Button>
              ))}
              <Button href={waLink(contact.whatsapp, "Hello Vishal Computers, I have an enquiry.")} variant="whatsapp" leftIcon={<Icon name="whatsapp" size={18} />}>
                WhatsApp
              </Button>
            </div>
          </div>

          <Card padding="lg" id="enquiry" className="scroll-mt-24">
            <SectionHeading
              align="left"
              as="h2"
              eyebrow="Send a Message"
              eyebrowHi="संदेश भेजें"
              title="Enquiry Form"
              className="mb-6"
            />
            <EnquiryForm prefillFromUrl />
          </Card>
        </div>
      </Section>
    </>
  );
}
