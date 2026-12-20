import { SITE, fullAddress, type PublicSettingsDto } from "@vc/shared";

/**
 * Contact details shown on the public site (top bar, footer, WhatsApp button, contact page).
 * Built from GET /settings/public (flat map: "phones" = "a, b", "address.line1", "hours.short", …), with
 * @vc/shared SITE as the fallback for every part that is missing or malformed. SEO metadata and JSON-LD stay on SITE.
 */
export interface ContactInfo {
  phones: string[];
  /** wa.me number with country code, digits only (e.g. 919084569937). */
  whatsapp: string;
  address: { line1: string; town: string; district: string; state: string; country: string; pincode?: string };
  fullAddress: string;
  hoursShort: string;
  hoursLong: string;
}

export const FALLBACK_CONTACT: ContactInfo = {
  phones: [...SITE.phones],
  whatsapp: SITE.whatsapp,
  address: { ...SITE.address },
  fullAddress: fullAddress(),
  hoursShort: SITE.hours,
  hoursLong: SITE.hoursLong,
};

const digits = (v: string | undefined) => (v ?? "").replace(/\D/g, "");

/** "+91 98765 43210" / "09876543210" / "9876543210" → "9876543210"; anything else → null. */
function mobile(v: string): string | null {
  let d = digits(v);
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

const clean = (v: string | undefined) => (typeof v === "string" ? v.trim() : "");

export function contactFromSettings(settings: PublicSettingsDto | null | undefined): ContactInfo {
  const s = settings ?? {};

  const phones = clean(s.phones)
    .split(",")
    .map((p) => mobile(p))
    .filter((p): p is string => p !== null)
    .slice(0, 3);

  const wa = mobile(clean(s.whatsapp));

  const line1 = clean(s["address.line1"]);
  const town = clean(s["address.town"]);
  const district = clean(s["address.district"]);
  const state = clean(s["address.state"]);
  // Only use the saved address when its main parts are all there (never mix it with the fallback).
  const hasAddress = Boolean(line1 && town && district && state);
  const pincode = clean(s["address.pincode"]);
  const address = hasAddress
    ? { line1, town, district, state, country: clean(s["address.country"]) || "India", ...(pincode ? { pincode } : {}) }
    : FALLBACK_CONTACT.address;
  const full = hasAddress
    ? `${address.line1}, ${address.town}, ${address.district}, ${address.state}${address.pincode ? ` ${address.pincode}` : ""}, ${address.country}`
    : FALLBACK_CONTACT.fullAddress;

  return {
    phones: phones.length > 0 ? phones : FALLBACK_CONTACT.phones,
    whatsapp: wa ? `91${wa}` : FALLBACK_CONTACT.whatsapp,
    address,
    fullAddress: full,
    hoursShort: clean(s["hours.short"]) || FALLBACK_CONTACT.hoursShort,
    hoursLong: clean(s["hours.long"]) || FALLBACK_CONTACT.hoursLong,
  };
}

export const waLink = (number: string, text?: string) => `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

export const mapsLinkFor = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
