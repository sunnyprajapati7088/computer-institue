import type { ReactNode } from "react";
import { PageHero } from "@/components/site/PageHero";
import { Section } from "@/components/site/Section";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";

/** Hero + card layout shared by register / login / forgot password, with a short "why an account" aside. */
export function AuthLayout({
  title,
  titleHi,
  intro,
  crumb,
  wide,
  children,
}: {
  title: string;
  titleHi: string;
  intro: ReactNode;
  crumb: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <PageHero title={title} titleHi={titleHi} breadcrumbs={[{ label: crumb }]} intro={intro} />
      <Section tone="surface">
        <div className={wide ? "mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1fr_18rem]" : "mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1fr_18rem]"}>
          <Card padding="lg">{children}</Card>
          <aside className="space-y-4 text-ink-soft">
            <h2 className="text-lg font-semibold text-navy-900">Your student portal</h2>
            <ul className="space-y-3">
              {[
                "Your own Student Registration ID",
                "Online admission, timed online exams and results",
                "Download certificates once they are issued",
                "Your password is stored hashed and Aadhaar encrypted",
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
