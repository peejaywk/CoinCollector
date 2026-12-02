// Where the device keeps the saved copy: one entry in Cache Storage, which (unlike localStorage)
// holds a large collection and is there for the page whether or not a service worker is running.
import type { OfflineCopy } from "./offline-copy";

const CACHE = "coincollector-saved-copy";
const KEY = "/api/offline-copy";

/** The API answered, but not with a saved copy (e.g. a server error): the app is reachable. */
export class CopyRefused extends Error {}

function available() {
  return typeof caches !== "undefined";
}

/** The copy saved on this device, or null if there isn't one yet. */
export async function readSavedCopy(): Promise<OfflineCopy | null> {
  if (!available()) return null;
  try {
    const response = await (await caches.open(CACHE)).match(KEY);
    return response ? ((await response.json()) as OfflineCopy) : null;
  } catch {
    return null;
  }
}

/**
 * Fetches a fresh copy and saves it in place of the old one. It throws a TypeError (or a timeout)
 * when the app can't be reached, and `CopyRefused` when it answers with an error.
 */
export async function fetchAndSaveCopy(): Promise<OfflineCopy> {
  const response = await fetch(KEY, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new CopyRefused(`The saved copy couldn't be updated (${response.status})`);
  const copy = (await response.clone().json()) as OfflineCopy;
  if (available()) await (await caches.open(CACHE)).put(KEY, response);
  return copy;
}
