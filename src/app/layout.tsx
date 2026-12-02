import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { ConnectionBanner, NavLink, SavedAt } from "@/offline/connection-ui";
import "./globals.css";

export const metadata: Metadata = {
  title: "CoinCollector",
  description: "A private catalogue of one collector's coins",
  applicationName: "CoinCollector",
  // iOS adds web apps to the home screen from Safari's share menu, using these rather than the manifest.
  appleWebApp: { capable: true, title: "CoinCollector", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafaf7" },
    { media: "(prefers-color-scheme: dark)", color: "#161614" },
  ],
  // Lets the bottom navigation sit above the home indicator (see .site-nav in globals.css).
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {/*
          Browsers fetch the manifest without cookies unless told otherwise, and Cloudflare Access
          would turn that request away to its login page. `use-credentials` sends the Access cookie.
          Next.js's manifest convention can't set this, so the link is written here.
        */}
        <link rel="manifest" href="/app.webmanifest" crossOrigin="use-credentials" />
        <header className="site-header">
          <Link href="/" className="brand">
            CoinCollector
          </Link>
          <nav className="site-nav" aria-label="Sections">
            <NavLink href="/catalogue">Catalogue</NavLink>
            <NavLink href="/items">Items</NavLink>
            <NavLink href="/locations">Locations</NavLink>
            <NavLink href="/goals">Goals</NavLink>
            <NavLink href="/history">History</NavLink>
          </nav>
        </header>
        <ConnectionBanner />
        <main>
          {children}
          <SavedAt />
        </main>
      </body>
    </html>
  );
}
