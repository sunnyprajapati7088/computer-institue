import { SITE, fullAddress, telLink, whatsappLink } from "@vc/shared";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { formatPhone } from "@/lib/phone";

/** Closing call-to-action band (home, about, education…). */
export function CtaBand({
  title = "Ready to start? Visit us or call today.",
  textHi = "आज ही हमसे संपर्क करें — प्रवेश, जनसेवा या स्टाम्प के लिए।",
  whatsappText = "Hello Vishal Computers, I have an enquiry.",
}: {
  title?: string;
  textHi?: string;
  whatsappText?: string;
}) {
  return (
    <section aria-labelledby="cta-title" className="bg-canvas py-14 sm:py-16">
      <Container>
        <div className="on-dark relative isolate overflow-hidden rounded-xl bg-navy-900 px-6 py-10 text-center shadow-raised sm:px-10">
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[radial-gradient(30rem_16rem_at_100%_0%,rgb(251_191_36/0.18),transparent_60%)]"
          />
          <h2 id="cta-title" className="text-2xl font-bold text-white sm:text-3xl">
            {title}
          </h2>
          <p lang="hi" className="mt-3 text-lg text-accent-300">
            {textHi}
          </p>
          <p className="mt-3 text-white/80">
            {fullAddress()} · {SITE.phones.map(formatPhone).join(" / ")}
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <Button href="/contact" variant="accent" size="lg">
              Contact Us
            </Button>
            <Button href={whatsappLink(whatsappText)} variant="whatsapp" size="lg" leftIcon={<Icon name="whatsapp" size={20} />}>
              WhatsApp Now
            </Button>
            <Button href={telLink(SITE.phones[0])} variant="ghost-on-dark" size="lg" leftIcon={<Icon name="phone" size={18} />}>
              Call {formatPhone(SITE.phones[0])}
            </Button>
          </div>
        </div>
      </Container>
    </section>
  );
}
