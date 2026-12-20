import type { Metadata, Viewport } from "next";
import { Mukta, Poppins } from "next/font/google";
import { SITE } from "@vc/shared";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { ServerWakingNotice } from "@/components/layout/ServerWakingNotice";
import { TopBar } from "@/components/layout/TopBar";
import { WhatsAppButton } from "@/components/layout/WhatsAppButton";
import { SITE_URL as siteUrl } from "@/lib/seo";
import "./globals.css";

// Both families ship Latin + Devanagari, so English and Hindi lines share one visual voice.
const poppins = Poppins({
  subsets: ["latin", "devanagari"],
  weight: ["500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

const mukta = Mukta({
  subsets: ["latin", "devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mukta",
  display: "swap",
});


export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `${SITE.name} | Computer Education, Janseva Kendra & Stamps`,
    template: `%s | ${SITE.name}`,
  },
  description: SITE.description,
  applicationName: SITE.shortName,
  keywords: [
    "computer institute Seohara",
    "computer course Bijnor",
    "Janseva Kendra Seohara",
    "rubber stamp Seohara",
    "Vishal Computers",
  ],
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: SITE.name,
    title: SITE.name,
    description: SITE.description,
    url: "/",
  },
  twitter: { card: "summary", title: SITE.name, description: SITE.description },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#071330",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${poppins.variable} ${mukta.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-accent-400 px-4 py-3 font-semibold text-navy-950 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <TopBar />
        <Header />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <Footer />
        <WhatsAppButton />
        <ServerWakingNotice />
      </body>
    </html>
  );
}
