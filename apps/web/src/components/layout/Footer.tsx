import Link from "next/link";
import { cacheLife } from "next/cache";
import { SITE, telLink } from "@vc/shared";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { LEGAL_LINKS, MAIN_NAV, SERVICE_LINKS } from "@/lib/nav";
import { waLink } from "@/lib/contact";
import { formatPhone } from "@/lib/phone";
import { getContactInfo } from "@/lib/server-data";
import { Logo } from "./Logo";

/** Cached so the footer stays in the static shell; refreshes daily (enough for a © year). */
async function currentYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

const headingClass = "mb-4 font-heading text-base font-semibold text-white";
const linkClass = "inline-flex min-h-11 items-center text-white/80 hover:text-accent-300 sm:min-h-9";

export async function Footer() {
  const [year, contact] = await Promise.all([currentYear(), getContactInfo()]);
  return (
    <footer data-site-chrome="" className="on-dark bg-navy-950 text-white/80 print:hidden">
      <Container className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-4">
          <Logo tone="dark" />
          <p>{SITE.description}</p>
          <p lang="hi">{SITE.taglineHi}</p>
        </div>

        <nav aria-labelledby="footer-quick-links">
          <h2 id="footer-quick-links" className={headingClass}>
            Quick Links
          </h2>
          <ul>
            {MAIN_NAV.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={linkClass}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-labelledby="footer-services">
          <h2 id="footer-services" className={headingClass}>
            Our Services
          </h2>
          <ul>
            {SERVICE_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={linkClass} prefetch={l.soon ? false : undefined}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className={headingClass}>Contact Details</h2>
          <address className="space-y-3 not-italic">
            <p className="flex gap-2">
              <Icon name="mapPin" size={18} className="mt-1 shrink-0 text-accent-400" />
              <span>{contact.fullAddress}</span>
            </p>
            {contact.phones.map((p) => (
              <p key={p}>
                <a href={telLink(p)} className={`${linkClass} gap-2`}>
                  <Icon name="phone" size={18} className="text-accent-400" />
                  {formatPhone(p)}
                </a>
              </p>
            ))}
            <p>
              <a href={waLink(contact.whatsapp)} target="_blank" rel="noopener noreferrer" className={`${linkClass} gap-2`}>
                <Icon name="whatsapp" size={18} className="text-whatsapp-500" />
                WhatsApp us
              </a>
            </p>
            <p className="flex gap-2">
              <Icon name="clock" size={18} className="mt-1 shrink-0 text-accent-400" />
              <span>{contact.hoursLong}</span>
            </p>
          </address>
        </div>
      </Container>

      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-2 py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {SITE.name}. All rights reserved.
          </p>
          <ul className="flex gap-4">
            {LEGAL_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={linkClass}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </div>
    </footer>
  );
}
