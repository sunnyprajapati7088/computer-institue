import Link from "next/link";
import { telLink } from "@vc/shared";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import type { ContactInfo } from "@/lib/contact";
import { formatPhone } from "@/lib/phone";
import { getContactInfo } from "@/lib/server-data";

/** Phones, town and hours from the admin's contact settings (cached 60 s; @vc/shared SITE as fallback). */
export async function TopBar() {
  return <TopBarView contact={await getContactInfo()} />;
}

export function TopBarView({ contact }: { contact: ContactInfo }) {
  return (
    <div data-site-chrome="" className="on-dark bg-navy-950 text-sm text-white/90 print:hidden">
      <Container className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-1">
        <ul className="flex flex-wrap items-center gap-x-4" aria-label="Phone numbers">
          {contact.phones.map((p) => (
            <li key={p}>
              <a href={telLink(p)} className="inline-flex min-h-11 items-center gap-1.5 hover:text-accent-300">
                <Icon name="phone" size={15} className="text-accent-400" />
                <span className="sr-only">Call </span>
                {formatPhone(p)}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-x-5">
          <p className="hidden items-center gap-1.5 lg:inline-flex">
            <Icon name="mapPin" size={15} className="text-accent-400" />
            {contact.address.town}, {contact.address.district}, {contact.address.state}
          </p>
          <p className="hidden items-center gap-1.5 md:inline-flex">
            <Icon name="clock" size={15} className="text-accent-400" />
            {contact.hoursShort}
          </p>
          <Link
            href="/certificate-verification"
            className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-accent-300 hover:text-accent-100"
          >
            <Icon name="shieldCheck" size={16} />
            Verify Certificate
          </Link>
        </div>
      </Container>
    </div>
  );
}
