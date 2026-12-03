// Whether the app can reach CoinCollector, and the saved copy it falls back on when it can't
// (ADR 0009). Reads go to the network while it's reachable and to the saved copy when it isn't.
// Writes need the network: they're refused offline rather than queued.
import { readFromCopy } from "./read-copy";
import { CopyRefused, fetchAndSaveCopy, readSavedCopy } from "./saved-copy";
import type { OfflineCopy } from "./offline-copy";

export type Connection = {
  /** False when the device is offline, or when the app couldn't be reached. */
  online: boolean;
  /** True when offline means the device has no network at all, rather than the app not answering. */
  deviceOffline: boolean;
  /** When the saved copy on this device was taken, or null if there's none yet. */
  savedAt: string | null;
};

export const OFFLINE_WRITE = "You’re offline. Changes need a connection.";

/** How long a read waits for the network before using the saved copy instead (a poor signal). */
const READ_TIMEOUT_MS = 10_000;
/** How often to try again while the app can't be reached. */
const RETRY_MS = 30_000;
/** Coming back to the app updates the saved copy if it's older than this. */
const STALE_MS = 5 * 60_000;

const SERVER: Connection = { online: true, deviceOffline: false, savedAt: null };
let state: Connection = SERVER;
const listeners = new Set<() => void>();

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const getConnection = () => state;
export const getServerConnection = () => SERVER;

function update(change: Partial<Connection>) {
  const next = { ...state, ...change };
  if (Object.entries(next).every(([key, value]) => state[key as keyof Connection] === value)) return;
  state = next;
  for (const listener of listeners) listener();
}

const deviceOnline = () => typeof navigator === "undefined" || navigator.onLine;

/** Called when a request failed to reach the app. */
export function markUnreachable() {
  update({ online: false, deviceOffline: !deviceOnline() });
}

// --- Reads and writes ---------------------------------------------------------------------------

// The API's JSON, as loosely typed as `response.json()`: each screen knows the shape it asked for.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ReadResult = { status: number; body: any };

/**
 * Reads from the API, or from the saved copy while the app can't be reached. A 404 from either
 * comes back as a result, not an error, so screens can say what's missing.
 */
export async function read(path: string): Promise<ReadResult> {
  if (state.online && deviceOnline()) {
    try {
      const response = await fetch(path, { signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
      return { status: response.status, body: await response.json().catch(() => ({})) };
    } catch {
      markUnreachable();
    }
  } else if (state.online) {
    markUnreachable();
  }
  const copy = await readSavedCopy();
  const answer = copy && readFromCopy(copy, path);
  if (!answer) {
    throw new Error(
      copy
        ? "You’re offline, and this isn’t in the saved copy."
        : "You’re offline, and there’s no saved copy on this device yet.",
    );
  }
  return answer as ReadResult;
}

/** Whether writes can be sent now. */
export function canWrite() {
  return state.online && deviceOnline();
}

/** Called after a write succeeds, so the saved copy catches up with it. */
export function changed() {
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => void sync(), 1_000);
}
let changeTimer: ReturnType<typeof setTimeout> | undefined;

// --- Keeping the saved copy up to date -----------------------------------------------------------

let syncing: Promise<void> | null = null;
let lastSynced = 0;

/** Updates the saved copy, and has the service worker save the pages that show it. */
export function sync(): Promise<void> {
  syncing ??= (async () => {
    if (!deviceOnline()) return markUnreachable();
    try {
      const copy = await fetchAndSaveCopy();
      await savePages(copy);
      lastSynced = Date.now();
      update({ online: true, deviceOffline: false, savedAt: copy.savedAt });
    } catch (error) {
      if (error instanceof CopyRefused) update({ online: true, deviceOffline: false });
      else markUnreachable();
    }
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

/** The pages that show the saved copy. The service worker keeps them for opening offline. */
export function offlinePages(copy: OfflineCopy): string[] {
  return [
    "/",
    "/items",
    "/locations",
    "/goals",
    ...copy.locations.map((location) => `/locations/${location.id}`),
    ...copy.goals.map(({ goal }) => `/goals/${goal.id}`),
  ];
}

async function savePages(copy: OfflineCopy) {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const worker = registration?.active;
  if (!worker) return;
  await new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(resolve, 60_000);
    channel.port1.onmessage = () => {
      clearTimeout(timer);
      resolve();
    };
    worker.postMessage({ type: "save-pages", urls: offlinePages(copy) }, [channel.port2]);
  });
}

/**
 * Starts watching the connection: shows the saved copy's age straight away, registers the service
 * worker, and updates the saved copy now, whenever the device comes back online, and after writes.
 * Returns a function that stops it.
 */
export function startConnection(serviceWorkerUrl: string | null): () => void {
  update({ online: deviceOnline(), deviceOffline: !deviceOnline() });
  void readSavedCopy().then((copy) => {
    if (copy && state.savedAt === null) update({ savedAt: copy.savedAt });
  });

  const ready = registerServiceWorker(serviceWorkerUrl);
  void ready.then(() => sync());

  const onOnline = () => void sync();
  const onOffline = () => markUnreachable();
  const onVisible = () => {
    if (document.visibilityState === "visible" && (!state.online || Date.now() - lastSynced > STALE_MS)) void sync();
  };
  const retry = setInterval(() => {
    if (!state.online && deviceOnline()) void sync();
  }, RETRY_MS);
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearInterval(retry);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/**
 * Registers the service worker, and waits (briefly) until it's active, so the first sync can ask
 * it to save the pages. Without a URL (in `next dev`, where assets aren't content-hashed) it
 * removes any service worker instead, so development never runs on cached code.
 */
async function registerServiceWorker(url: string | null): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    if (url === null) {
      for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
      return;
    }
    await navigator.serviceWorker.register(url, { scope: "/" });
    await Promise.race([navigator.serviceWorker.ready, new Promise((resolve) => setTimeout(resolve, 10_000))]);
  } catch {
    // No service worker (e.g. a private window): reads still fall back to the saved copy.
  }
}
