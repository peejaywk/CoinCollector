import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "CoinCollector",
  description: "A private catalogue of one collector's coins",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            CoinCollector
          </Link>
          <nav className="row">
            <Link href="/catalogue">Catalogue</Link>
            <Link href="/items">Items</Link>
            <Link href="/locations">Locations</Link>
            <Link href="/goals">Goals</Link>
            <Link href="/history">History</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
