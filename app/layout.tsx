import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DemoBanner } from "@/components/ui";
import { PwaRegister } from "@/components/Pwa";
import "./globals.css";

export const metadata: Metadata = {
  title: "AayaKya — live delivery tracking for local shops",
  description:
    "AayaKya: live delivery tracking for local shops, restaurants and pharmacies. Customer and rider need no app — just a link.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "AayaKya", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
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
        <PwaRegister />
        <DemoBanner />
        <main className="app">{children}</main>
      </body>
    </html>
  );
}
