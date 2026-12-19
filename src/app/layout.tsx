import type { Metadata } from "next";
import localFont from "next/font/local";
import "../styles/tokens.css";
import "./globals.css";

// Self-hosted, latin-only woff2 files. next/font preloads them and adds a metric-matched
// fallback face, so text never reflows when they arrive. tokens.css maps these to the type roles.
const antonio = localFont({
  src: "../styles/fonts/antonio-latin-wght.woff2",
  weight: "100 700",
  display: "swap",
  variable: "--font-antonio-face",
});
const inter = localFont({
  src: "../styles/fonts/inter-latin-wght.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-inter-face",
});
const plexMono = localFont({
  src: "../styles/fonts/ibm-plex-mono-latin-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-plex-mono-face",
});

export const metadata: Metadata = {
  title: "Ramble",
  description: "Talk to your GitHub repos and code factory by voice.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${antonio.variable} ${inter.variable} ${plexMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
