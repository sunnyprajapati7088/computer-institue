import type { Metadata } from "next";
import { whatsappLink } from "@vc/shared";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { ICON_NAMES, Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { FormDemo } from "./FormDemo";

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

const COLOR_GROUPS: { name: string; tokens: { token: string; className: string; note?: string }[] }[] = [
  {
    name: "Navy (trust)",
    tokens: [
      { token: "navy-950", className: "bg-navy-950", note: "Hero, top bar, footer" },
      { token: "navy-900", className: "bg-navy-900", note: "Headings" },
      { token: "navy-800", className: "bg-navy-800" },
      { token: "navy-700", className: "bg-navy-700" },
    ],
  },
  {
    name: "Blue (primary)",
    tokens: [
      { token: "brand-400", className: "bg-brand-400", note: "Highlight on navy" },
      { token: "brand-600", className: "bg-brand-600", note: "Primary button" },
      { token: "brand-700", className: "bg-brand-700", note: "Links" },
      { token: "brand-50", className: "bg-brand-50" },
    ],
  },
  {
    name: "Amber (accent)",
    tokens: [
      { token: "accent-300", className: "bg-accent-300", note: "Eyebrows on navy" },
      { token: "accent-400", className: "bg-accent-400", note: "Accent button" },
      { token: "accent-700", className: "bg-accent-700", note: "Amber text on white" },
      { token: "accent-100", className: "bg-accent-100" },
    ],
  },
  {
    name: "Neutrals & states",
    tokens: [
      { token: "ink", className: "bg-ink", note: "Body text" },
      { token: "ink-soft", className: "bg-ink-soft", note: "Secondary text" },
      { token: "border", className: "bg-border" },
      { token: "canvas", className: "bg-canvas" },
      { token: "success-700", className: "bg-success-700" },
      { token: "warning-700", className: "bg-warning-700" },
      { token: "danger-700", className: "bg-danger-700" },
      { token: "whatsapp-700", className: "bg-whatsapp-700" },
    ],
  },
];

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-5 border-t border-border pt-10">
      <h2 id={id} className="text-2xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function DesignSystemPage() {
  return (
    <Container className="space-y-12 py-12">
      <SectionHeading
        as="h1"
        align="left"
        eyebrow="Internal"
        eyebrowHi="डिज़ाइन सिस्टम"
        title="Vishal Computers design system"
        intro="Tokens and components for the public site, student portal and admin. Not indexed by search engines."
      />

      <Section id="ds-colors" title="Colours">
        <div className="grid gap-6 md:grid-cols-2">
          {COLOR_GROUPS.map((g) => (
            <div key={g.name}>
              <h3 className="mb-3 text-base font-semibold">{g.name}</h3>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {g.tokens.map((t) => (
                  <li key={t.token} className="text-sm">
                    <div className={`h-14 rounded-md ring-1 ring-black/10 ${t.className}`} />
                    <p className="mt-1 font-mono text-xs">{t.token}</p>
                    {t.note ? <p className="text-xs text-ink-soft">{t.note}</p> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section id="ds-type" title="Typography">
        <Card className="space-y-3">
          <p className="text-sm text-ink-soft">Headings: Poppins 500–700 · Body: Mukta 400–700 (both Latin + Devanagari)</p>
          <p className="font-heading text-4xl font-bold text-navy-900">Heading 4xl · शीर्षक</p>
          <p className="font-heading text-2xl font-semibold text-navy-900">Heading 2xl · कंप्यूटर शिक्षा</p>
          <p className="text-lg">
            Body large — Computer education, Janseva Kendra and custom stamps in one place.
          </p>
          <p lang="hi" className="text-lg">
            कंप्यूटर शिक्षा, जनसेवा केंद्र एवं कस्टम स्टाम्प – एक ही जगह।
          </p>
          <p className="text-sm text-ink-soft">Small / secondary text — 14px, slate, 7.5:1 contrast.</p>
        </Card>
      </Section>

      <Section id="ds-radii" title="Radii & shadows">
        <div className="flex flex-wrap gap-4">
          {["rounded-sm", "rounded-md", "rounded-lg", "rounded-xl", "rounded-full"].map((r) => (
            <div key={r} className={`flex size-24 items-center justify-center bg-surface text-xs shadow-card ring-1 ring-border ${r}`}>
              {r}
            </div>
          ))}
          <div className="flex size-24 items-center justify-center rounded-lg bg-surface text-xs shadow-raised">shadow-raised</div>
        </div>
      </Section>

      <Section id="ds-buttons" title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="accent">Accent</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="whatsapp" href={whatsappLink()} leftIcon={<Icon name="whatsapp" size={18} />}>
            WhatsApp
          </Button>
          <Button href="/" variant="primary" rightIcon={<Icon name="arrowRight" size={18} />}>
            As a link
          </Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Button disabled>Disabled</Button>
          <Button loading>Loading</Button>
        </div>
        <div className="on-dark flex flex-wrap gap-3 rounded-lg bg-navy-950 p-5">
          <Button variant="accent">Explore Courses</Button>
          <Button variant="ghost-on-dark">Contact Us</Button>
        </div>
      </Section>

      <Section id="ds-badges" title="Badges">
        <div className="flex flex-wrap gap-2">
          <Badge>Diploma</Badge>
          <Badge tone="accent">Popular</Badge>
          <Badge tone="success">Approved</Badge>
          <Badge tone="warning">Pending</Badge>
          <Badge tone="danger">Rejected</Badge>
          <Badge tone="neutral">6 months</Badge>
          <span className="rounded-md bg-navy-950 p-1">
            <Badge tone="on-dark">On dark</Badge>
          </span>
        </div>
      </Section>

      <Section id="ds-cards" title="Cards & section heading">
        <SectionHeading
          eyebrow="Our Services"
          eyebrowHi="हमारी सेवाएँ"
          title="Everything you need, in one place"
          intro="Section headings pair an English eyebrow with Hindi, a title and an optional intro."
        />
        <div className="grid gap-4 sm:grid-cols-3">
          {(
            [
              ["monitor", "Computer Education", "13+ job-focused courses"],
              ["landmark", "Janseva Kendra", "Aadhaar, PAN, certificates"],
              ["stamp", "Stamps Prints", "Custom rubber stamps & mohar"],
            ] as const
          ).map(([icon, title, text]) => (
            <Card key={title} interactive>
              <span className="flex size-12 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                <Icon name={icon} size={24} />
              </span>
              <h3 className="mt-4 text-lg font-semibold">{title}</h3>
              <p className="mt-1 text-ink-soft">{text}</p>
            </Card>
          ))}
        </div>
      </Section>

      <Section id="ds-icons" title="Icons">
        <ul className="grid grid-cols-4 gap-3 sm:grid-cols-8 lg:grid-cols-10">
          {ICON_NAMES.map((n) => (
            <li key={n} className="flex flex-col items-center gap-1 rounded-md bg-surface p-3 text-navy-900 ring-1 ring-border">
              <Icon name={n} size={24} />
              <span className="text-[0.7rem] text-ink-soft">{n}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="ds-alerts" title="Alerts">
        <div className="grid gap-3 md:grid-cols-2">
          <Alert tone="info" title="Information" live={false}>
            Certificates are available about 7 days after the result.
          </Alert>
          <Alert tone="success" title="Enquiry sent" live={false}>
            We will call you back soon.
          </Alert>
          <Alert tone="warning" title="Waking up the server…" live={false}>
            The first request after a quiet period can take up to a minute.
          </Alert>
          <Alert tone="error" title="Could not submit" live={false}>
            Please check the highlighted fields.
          </Alert>
        </div>
      </Section>

      <Section id="ds-loading" title="Spinner & skeleton">
        <div className="flex items-center gap-6">
          <Spinner className="text-brand-600" />
          <Spinner size={32} className="text-accent-600" />
        </div>
        <Card className="space-y-3" aria-hidden="true">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </Card>
      </Section>

      <Section id="ds-forms" title="Form kit">
        <Card padding="lg">
          <FormDemo />
        </Card>
      </Section>
    </Container>
  );
}
