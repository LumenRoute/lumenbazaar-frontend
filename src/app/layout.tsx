import type { Metadata } from "next";

import { AppShell } from "@/components/layout/app-shell";
import { getMetadataOrigin } from "@/services/resource-detail";

import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  description: "Inspect Stellar x402 resources, payments, and operator status.",
  metadataBase: new URL(getMetadataOrigin()),
  openGraph: {
    description: "Inspect Stellar x402 resources, payments, and operator status.",
    siteName: "LumenBazaar",
    title: "LumenBazaar",
    type: "website"
  },
  title: "LumenBazaar",
  twitter: {
    card: "summary",
    description: "Inspect Stellar x402 resources, payments, and operator status.",
    title: "LumenBazaar"
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
