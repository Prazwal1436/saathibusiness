import type { Metadata, Viewport } from "next";
import { Manrope, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

const devanagari = Noto_Sans_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  display: "swap",
  weight: ["400", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://saathibusiness.com"),
  title: {
    default: "Saathi Business — Run your whole business from one place",
    template: "%s · Saathi Business",
  },
  description:
    "Saathi Business connects billing, inventory, purchases, khata, payments and tax-ready accounting for Nepali shops and small businesses. Enter once. Generate everything.",
  keywords: [
    "Nepal POS software",
    "billing software Nepal",
    "inventory management Nepal",
    "VAT billing software",
    "khata software",
    "small business software Nepal",
    "Saathi Business",
  ],
  applicationName: "Saathi Business",
  openGraph: {
    title: "Saathi Business — Enter once. Run everything.",
    description:
      "One connected system for billing, stock, khata, payments and tax-ready books. Built for Nepal.",
    siteName: "Saathi Business",
    locale: "en_NP",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Saathi Business — Enter once. Run everything.",
    description:
      "One connected system for billing, stock, khata, payments and tax-ready books. Built for Nepal.",
  },
};

export const viewport: Viewport = {
  themeColor: "#061913",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${devanagari.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-sand-50 text-ink-950">{children}</body>
    </html>
  );
}
