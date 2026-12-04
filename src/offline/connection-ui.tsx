"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { getConnection, getServerConnection, startConnection, subscribe, type Connection } from "./connection";

/** Whether the app can reach CoinCollector, and how fresh the saved copy is. */
export function useConnection(): Connection {
  return useSyncExternalStore(subscribe, getConnection, getServerConnection);
}

// Set per build in next.config.ts. Each build registers its own service worker (see public/sw.js).
// In `next dev` there's none: development code isn't content-hashed, so it mustn't be cached.
const SERVICE_WORKER = process.env.NODE_ENV === "production" ? `/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID}` : null;

const formatTime = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

/**
 * Watches the connection and keeps the saved copy up to date, and says so when the app is
 * offline, with the time of the saved copy it's showing. Rendered once, in the layout.
 */
export function ConnectionBanner() {
  const { online, deviceOffline, savedAt } = useConnection();
  useEffect(() => startConnection(SERVICE_WORKER), []);
  if (online) return null;
  return (
    <div role="status" className="connection-banner">
      <strong>{deviceOffline ? "You’re offline." : "Can’t reach CoinCollector."}</strong>{" "}
      {savedAt ? `Showing your saved copy from ${formatTime(savedAt)}.` : "There’s no saved copy on this device yet."}{" "}
      Changes need a connection.
      {!deviceOffline && " If your Cloudflare Access session has ended, reload to sign in again."}
    </div>
  );
}

/** A quiet pill in the header saying when the saved copy was last updated, while online. */
export function SavedAt() {
  const { online, savedAt } = useConnection();
  if (!online || !savedAt) return null;
  return (
    <span className="status-pill saved-at" data-saved-at={savedAt}>
      Saved for offline use {formatSavedTime(savedAt)}
    </span>
  );
}

/** "20:05" today, else "3 Dec, 20:05". */
const formatSavedTime = (iso: string) => {
  const date = new Date(iso);
  const today = date.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(
    undefined,
    today ? { timeStyle: "short" } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
  ).format(date);
};

export const NEEDS_CONNECTION = "Needs a connection";

/**
 * Wraps controls that change something. Offline, they're all disabled (a disabled fieldset
 * disables every control inside it) rather than letting a change be queued.
 */
export function Writes({ children }: { children: ReactNode }) {
  const { online } = useConnection();
  return (
    <fieldset className="writes" disabled={!online} title={online ? undefined : NEEDS_CONNECTION}>
      {children}
    </fieldset>
  );
}

/** A link to a screen for making a change, e.g. "New Type". Offline it's shown disabled. */
export function WriteLink({ children, className, ...props }: ComponentProps<typeof Link>) {
  const { online } = useConnection();
  if (online) {
    return (
      <Link className={className} {...props}>
        {children}
      </Link>
    );
  }
  return (
    <a className={`${className ?? ""} disabled`} aria-disabled="true" title={NEEDS_CONNECTION}>
      {children}
    </a>
  );
}

/** A link in the site navigation, marked when it's the current section. */
export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname();
  const current = pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
  return (
    <Link href={href} aria-current={current ? "page" : undefined}>
      {children}
    </Link>
  );
}
