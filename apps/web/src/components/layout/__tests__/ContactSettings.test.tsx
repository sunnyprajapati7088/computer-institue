import { SITE, fullAddress, type PublicSettingsDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { contactFromSettings } from "@/lib/contact";
import { MockLink } from "@/test/next-mocks";
import { Footer } from "../Footer";
import { TopBar } from "../TopBar";
import { WhatsAppButton } from "../WhatsAppButton";

const settings = vi.hoisted(() => ({ value: {} as Record<string, string> }));
vi.mock("@/lib/server-data", async () => {
  const { contactFromSettings: build } = await import("@/lib/contact");
  return { getContactInfo: async () => build(settings.value) };
});
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/link", () => ({ default: MockLink }));

/** What GET /settings/public returns after the admin saved new contact details. */
const SAVED: PublicSettingsDto = {
  phones: "9876543210, 9123456780, 8000000001",
  whatsapp: "9876543210",
  "address.line1": "Station Road",
  "address.town": "Dhampur",
  "address.district": "Bijnor",
  "address.state": "Uttar Pradesh",
  "address.country": "India",
  "address.pincode": "246761",
  "address.full": "stale full address",
  "hours.short": "Mon–Sat 10–6",
  "hours.long": "Monday to Saturday, 10 AM to 6 PM",
};

describe("public contact details follow the admin settings", () => {
  beforeEach(() => {
    settings.value = {};
  });

  it("contactFromSettings: uses the settings, falls back to SITE for missing or bad parts", () => {
    const c = contactFromSettings(SAVED);
    expect(c.phones).toEqual(["9876543210", "9123456780", "8000000001"]);
    expect(c.whatsapp).toBe("919876543210");
    expect(c.fullAddress).toBe("Station Road, Dhampur, Bijnor, Uttar Pradesh 246761, India");
    expect(c.hoursShort).toBe("Mon–Sat 10–6");

    const empty = contactFromSettings({});
    expect(empty.phones).toEqual([...SITE.phones]);
    expect(empty.whatsapp).toBe(SITE.whatsapp);
    expect(empty.fullAddress).toBe(fullAddress());
    expect(empty.hoursLong).toBe(SITE.hoursLong);

    // The seed stores WhatsApp with the country code; an incomplete address is never mixed with the fallback.
    const partial = contactFromSettings({ phones: "12, abc", whatsapp: "919084569937", "address.town": "Dhampur" });
    expect(partial.phones).toEqual([...SITE.phones]);
    expect(partial.whatsapp).toBe("919084569937");
    expect(partial.address).toEqual(SITE.address);
  });

  it("TopBar shows the saved phones, town and short hours", async () => {
    settings.value = SAVED;
    render(await TopBar());
    const phones = screen.getByRole("list", { name: "Phone numbers" });
    expect(within(phones).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["tel:9876543210", "tel:9123456780", "tel:8000000001"]);
    expect(screen.getByText(/Dhampur, Bijnor, Uttar Pradesh/)).toBeInTheDocument();
    expect(screen.getByText("Mon–Sat 10–6")).toBeInTheDocument();
  });

  it("TopBar falls back to SITE when the API has nothing", async () => {
    render(await TopBar());
    const phones = screen.getByRole("list", { name: "Phone numbers" });
    expect(within(phones).getAllByRole("link")).toHaveLength(SITE.phones.length);
    expect(screen.getByText(SITE.hours)).toBeInTheDocument();
  });

  it("Footer and the WhatsApp button use the saved details", async () => {
    settings.value = SAVED;
    render(
      <>
        {await Footer()}
        {await WhatsAppButton()}
      </>,
    );
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("Station Road, Dhampur, Bijnor, Uttar Pradesh 246761, India");
    expect(footer).toHaveTextContent("Monday to Saturday, 10 AM to 6 PM");
    expect(within(footer).getByRole("link", { name: /WhatsApp us/ })).toHaveAttribute("href", "https://wa.me/919876543210");
    expect(within(footer).getByRole("link", { name: "+91 91234 56780" })).toHaveAttribute("href", "tel:9123456780");
    expect(screen.getByRole("link", { name: /Chat with us on WhatsApp/ }).getAttribute("href")).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
  });

  it("Footer falls back to SITE", async () => {
    render(await Footer());
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent(fullAddress());
    expect(within(footer).getByRole("link", { name: /WhatsApp us/ })).toHaveAttribute("href", `https://wa.me/${SITE.whatsapp}`);
  });
});
