import type { Metadata } from "next";
import { SITE, fullAddress, whatsappLink } from "@vc/shared";
import { GalleryGrid } from "@/components/gallery/GalleryGrid";
import { CtaBand } from "@/components/site/CtaBand";
import { PageHero } from "@/components/site/PageHero";
import { Section } from "@/components/site/Section";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { pageMetadata } from "@/lib/seo";
import { getGallery } from "@/lib/server-data";

export const metadata: Metadata = pageMetadata({
  title: "Gallery — Classroom, Lab & Services",
  description: `Photos of the ${SITE.name} computer lab, classes, Janseva Kendra counter, stamp making and certificate days.`,
  path: "/gallery",
});

export default async function GalleryPage() {
  const { images } = await getGallery();
  return (
    <>
      <PageHero title="Our Gallery" titleHi="हमारी गैलरी — क्लासरूम, लैब और सेवाएँ" breadcrumbs={[{ label: "Gallery" }]} />
      <Section tone="surface" labelledBy="gallery-title">
        <h2 id="gallery-title" className="sr-only">
          Photos
        </h2>
        {images.length > 0 ? (
          <GalleryGrid images={images} />
        ) : (
          <div className="mx-auto max-w-2xl rounded-xl border border-dashed border-border-strong bg-canvas p-8 text-center sm:p-12">
            <span className="inline-flex size-16 items-center justify-center rounded-full bg-brand-50 text-brand-700">
              <Icon name="image" size={32} />
            </span>
            <h3 className="mt-5 text-xl font-bold">New photos are coming soon</h3>
            <p lang="hi" className="mt-1 text-ink-soft">
              नई तस्वीरें जल्द ही यहाँ होंगी।
            </p>
            <p className="mt-3 text-ink-soft">
              Want to see our computer lab, classes or stamp samples? Ask us on WhatsApp for photos, or visit us at {fullAddress()}.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Button href={whatsappLink("Hello, please share some photos of your centre and stamp samples.")} variant="whatsapp" leftIcon={<Icon name="whatsapp" size={18} />}>
                Ask on WhatsApp
              </Button>
              <Button href="/contact" variant="outline">
                Visit / Contact Us
              </Button>
            </div>
          </div>
        )}
      </Section>
      <CtaBand />
    </>
  );
}
