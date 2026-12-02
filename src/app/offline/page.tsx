import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Not saved for offline · CoinCollector" };

/**
 * What the installed app shows offline for a page that isn't saved on the device. The service
 * worker keeps it from the start (see public/sw.js).
 */
export default function OfflinePage() {
  return (
    <>
      <h1>Not saved for offline</h1>
      <p>This page isn’t in the copy saved on this device, so it needs a connection.</p>
      <p>Offline, you can still see:</p>
      <ul className="list">
        <li>
          <Link href="/items" className="link-row">
            Items
          </Link>
        </li>
        <li>
          <Link href="/locations" className="link-row">
            Locations
          </Link>
        </li>
        <li>
          <Link href="/goals" className="link-row">
            Goals and their Gaps
          </Link>
        </li>
      </ul>
    </>
  );
}
