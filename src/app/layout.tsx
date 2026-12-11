import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";

import tabIcon from "@/components/brand/tab-icon.png";

import "./globals.css";

const manrope = localFont({ src: "./fonts/manrope-variable.woff2", variable: "--font-manrope", display: "swap", weight: "200 800" });

export const metadata: Metadata = {
  title: {
    default: "MusicalPay",
    template: "%s · MusicalPay",
  },
  description: "Administración privada de Cristian Santiago Music.",
  robots: { index: false, follow: false },
  icons: { icon: { url: tabIcon.src, sizes: `${tabIcon.width}x${tabIcon.height}`, type: "image/png" } },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f5f4f0",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es" className={manrope.variable}>
      <body>{children}</body>
    </html>
  );
}

