import type { Metadata } from "next";
import { SITE, whatsappLink } from "@vc/shared";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";

// Next.js already adds <meta name="robots" content="noindex"> to 404 responses.
export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <Container size="md" className="py-20 text-center sm:py-28">
      <p className="font-heading text-6xl font-bold text-brand-600 sm:text-7xl">404</p>
      <h1 className="mt-4 text-2xl font-bold sm:text-3xl">Sorry, we couldn&apos;t find that page</h1>
      <p lang="hi" className="mt-2 text-lg text-ink-soft">
        क्षमा करें, यह पेज उपलब्ध नहीं है।
      </p>
      <p className="mx-auto mt-4 max-w-xl text-ink-soft">
        The link may be old or mistyped. Try the home page, or contact {SITE.shortName} and we will help you.
      </p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Button href="/" leftIcon={<Icon name="home" size={18} />}>
          Go to Home
        </Button>
        <Button href="/contact" variant="outline">
          Contact Us
        </Button>
        <Button href={whatsappLink("Hello, I need help finding a page on your website.")} variant="whatsapp" leftIcon={<Icon name="whatsapp" size={18} />}>
          WhatsApp
        </Button>
      </div>
    </Container>
  );
}
