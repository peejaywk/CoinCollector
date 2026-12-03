import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { ConnectionBanner, NavLink, SavedAt } from "@/offline/connection-ui";
import { CatalogueIcon, GoalsIcon, HistoryIcon, HomeIcon, ItemsIcon, LocationsIcon } from "./section-icons";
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
    { media: "(prefers-color-scheme: light)", color: "#fbfaf7" },
    { media: "(prefers-color-scheme: dark)", color: "#16171b" },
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
            <span className="brand-mark" aria-hidden="true" />
            CoinCollector
          </Link>
          <nav className="site-nav" aria-label="Sections">
            <NavLink href="/">
              <HomeIcon />
              Home
            </NavLink>
            <NavLink href="/catalogue">
              <CatalogueIcon />
              Catalogue
            </NavLink>
            <NavLink href="/items">
              <ItemsIcon />
              Items
            </NavLink>
            <NavLink href="/locations">
              <LocationsIcon />
              Locations
            </NavLink>
            <NavLink href="/goals">
              <GoalsIcon />
              Goals
            </NavLink>
            <NavLink href="/history">
              <HistoryIcon />
              History
            </NavLink>
          </nav>
          <SavedAt />
        </header>
        <ConnectionBanner />
        <main>{children}</main>
      </body>
    </html>
  );
}
