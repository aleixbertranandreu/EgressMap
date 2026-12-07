import type { Metadata } from "next";
import { Archivo, Instrument_Serif, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { TopNav } from "@/components/layout/top-nav";
import { QueryProvider } from "@/components/providers/query-provider";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const archivo = Archivo({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "EgressMap — European Web Sovereignty from Orbit",
    template: "%s | EgressMap",
  },
  description:
    "Watch where European websites send user data before consent and after Reject All — separating Anycast edge location (RIPEstat) from corporate parent jurisdiction (GLEIF LEI).",
};

interface RootLayoutProps {
  children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable} ${archivo.variable}`}
    >
      <body className="min-h-screen bg-canvas font-sans text-[14.5px] leading-relaxed text-body antialiased selection:bg-cobalt-bg selection:text-ink">
        <QueryProvider>
          <TopNav />
          {children}
        </QueryProvider>
      </body>
    </html>
  );
}
