import type { Metadata } from "next";
import { formatINR } from "@vc/shared";
import { StampShop } from "@/components/stamps/StampShop";
import { PageHero } from "@/components/site/PageHero";
import { Section } from "@/components/site/Section";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { pageMetadata } from "@/lib/seo";
import { getStampTypes } from "@/lib/server-data";

export const metadata: Metadata = pageMetadata({
  title: "Custom Rubber Stamps & Mohar — Order Online",
  description:
    "Self-inking, round, square, office, school, bank, advocate and notary stamps in Seohara from ₹300. Order online with your text and a reference image.",
  path: "/stamps",
});

export default async function StampsPage() {
  const stampTypes = await getStampTypes();
  const prices = stampTypes.map((t) => t.price);
  const from = prices.length ? Math.min(...prices) : 0;

  return (
    <>
      <PageHero
        eyebrow="STAMPS PRINTS"
        title="Custom Rubber Stamps & Mohar"
        titleHi="कस्टम रबर स्टाम्प और मोहर"
        breadcrumbs={[{ label: "Stamps Prints" }]}
        intro={`Sharp, durable stamps for offices, schools, banks, advocates and notaries — you give the text and size, we make exactly that.${from ? ` Prices from ${formatINR(from)}.` : ""}`}
      />
      <Section tone="canvas" labelledBy="types-title">
        <SectionHeading
          id="types-title"
          eyebrow="Stamp Types"
          eyebrowHi="स्टाम्प के प्रकार"
          title="Choose Your Stamp"
          intro="Every stamp is made to order with your exact text."
          className="mb-10"
        />
        <StampShop stampTypes={stampTypes} />
      </Section>
    </>
  );
}
