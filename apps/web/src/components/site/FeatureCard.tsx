import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Icon, type IconName } from "@/components/ui/Icon";

/** Icon + title + short text. Used for values, "why choose us", highlights. */
export function FeatureCard({
  icon,
  title,
  titleHi,
  children,
  headingLevel = "h3",
}: {
  icon: IconName;
  title: string;
  titleHi?: string;
  children: ReactNode;
  headingLevel?: "h2" | "h3";
}) {
  const Heading = headingLevel;
  return (
    <Card className="h-full">
      <span className="inline-flex size-12 items-center justify-center rounded-md bg-brand-50 text-brand-700">
        <Icon name={icon} size={24} />
      </span>
      <Heading className="mt-4 text-lg font-semibold">{title}</Heading>
      {titleHi ? (
        <p lang="hi" className="text-sm font-semibold text-accent-700">
          {titleHi}
        </p>
      ) : null}
      <div className="mt-2 text-ink-soft">{children}</div>
    </Card>
  );
}
