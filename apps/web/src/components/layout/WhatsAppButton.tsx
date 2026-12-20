import { Icon } from "@/components/ui/Icon";
import { waLink } from "@/lib/contact";
import { getContactInfo } from "@/lib/server-data";

/**
 * Floating WhatsApp chat button (bottom-right, clear of the iOS home indicator). The number comes from the
 * admin's contact settings (cached 60 s; @vc/shared SITE as fallback).
 */
export async function WhatsAppButton() {
  const { whatsapp } = await getContactInfo();
  return (
    <a
      href={waLink(whatsapp, "Hello Vishal Computers, I have an enquiry.")}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp (opens in a new tab)"
      data-site-chrome=""
      className="print:hidden fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-full bg-whatsapp-700 text-white shadow-raised transition-transform duration-200 ease-out hover:scale-105 hover:bg-whatsapp-800"
    >
      <Icon name="whatsapp" size={30} />
    </a>
  );
}
