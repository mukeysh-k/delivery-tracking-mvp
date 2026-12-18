import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DemoBanner } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: "Delivery Tracking",
  description:
    "Delivery tracking for local shops, restaurants and pharmacies. Customer and rider need no app — just a link.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Delivery Tracking" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b6e4f",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <DemoBanner />
        <main className="app">{children}</main>
      </body>
    </html>
  );
}
