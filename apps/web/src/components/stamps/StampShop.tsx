"use client";

import { formatINR, type StampTypeDto } from "@vc/shared";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { StampOrderForm } from "./StampOrderForm";

/** Stamp type cards + order form. "Order Now" preselects the type and jumps to the form. */
export function StampShop({ stampTypes }: { stampTypes: StampTypeDto[] }) {
  const [stampType, setStampType] = useState("");

  const orderNow = (name: string) => {
    setStampType(name);
    const section = document.getElementById("order");
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    // Move focus into the form for keyboard and screen-reader users.
    window.setTimeout(() => document.querySelector<HTMLElement>("#order input[name='customerName']")?.focus({ preventScroll: true }), 300);
  };

  return (
    <>
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label="Stamp types">
        {stampTypes.map((t) => (
          <li key={t.id} className="flex h-full flex-col rounded-lg border border-border bg-surface p-5 shadow-card">
            <span className="inline-flex size-11 items-center justify-center rounded-md bg-accent-100 text-accent-700">
              <Icon name="stamp" size={22} />
            </span>
            <h3 className="mt-3 text-base font-semibold">{t.name}</h3>
            <p className="text-sm text-ink-soft">
              <span className="sr-only">Size: </span>
              {t.size}
            </p>
            <p className="mt-2 flex-1 text-sm text-ink-soft">{t.description}</p>
            <p className="mt-3 font-heading text-2xl font-bold text-navy-900">
              <span className="sr-only">Price: </span>
              {formatINR(t.price)}
            </p>
            <Button size="sm" variant="outline" className="mt-3" onClick={() => orderNow(t.name)} aria-label={`Order Now: ${t.name}`}>
              Order Now
            </Button>
          </li>
        ))}
      </ul>

      <section id="order" aria-labelledby="order-title" className="mt-14 scroll-mt-24 rounded-xl border border-border bg-surface p-6 shadow-card sm:p-8">
        <h2 id="order-title" className="text-2xl font-bold sm:text-3xl">
          Order Your Stamp
        </h2>
        <p lang="hi" className="font-semibold text-accent-700">
          ऑनलाइन स्टाम्प ऑर्डर करें
        </p>
        <p className="mt-2 mb-6 text-ink-soft">Every stamp is made to order with your exact text. Fill in the form and we will confirm by WhatsApp or phone.</p>
        <StampOrderForm stampTypes={stampTypes} stampType={stampType} onStampTypeChange={setStampType} />
      </section>
    </>
  );
}
