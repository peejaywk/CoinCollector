// CoinCollector's service worker (ADR 0009). It keeps the app's pages and their scripts and styles
// so the installed app opens offline. It never touches the collection's data: the page saves its
// own copy of that (src/offline/), and every /api request goes straight to the network. Nor does it
// touch anything from another origin, such as Numista's images or the signed URLs of Item photos.
//
// It's registered as /sw.js?v=<build id>, so every release installs a fresh worker with fresh
// caches, and drops the previous release's.

const VERSION = new URL(self.location.href).searchParams.get("v") || "unversioned";
const PAGES = `coincollector-pages-${VERSION}`;
const ASSETS = `coincollector-assets-${VERSION}`;
const OFFLINE_PAGE = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // The page shown offline for anything that wasn't saved. It goes through Cloudflare Access
      // like any request: the worker's fetches carry the Access cookie, as same-origin requests do.
      await savePage(OFFLINE_PAGE);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([PAGES, ASSETS]);
      for (const name of await caches.keys()) {
        if (/^coincollector-(pages|assets)-/.test(name) && !keep.has(name)) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

// The page asks for the pages that show its saved copy to be kept, and is told when they are.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "save-pages") return;
  const urls = Array.isArray(event.data.urls) ? event.data.urls.filter((url) => typeof url === "string") : [];
  event.waitUntil(
    (async () => {
      const pages = await caches.open(PAGES);
      for (const url of [OFFLINE_PAGE, ...urls]) {
        if (!(await pages.match(url, { ignoreVary: true }))) await savePage(url).catch(() => {});
      }
      event.ports[0]?.postMessage({ type: "pages-saved" });
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(page(request, url));
  } else if (url.pathname.startsWith("/_next/static/")) {
    // Content-hashed: a URL's content never changes, so a kept copy is always right.
    event.respondWith(asset(request));
  }
  // Everything else (router data for in-app navigation, icons, the manifest) goes to the network.
  // When in-app navigation can't fetch its data, Next.js loads the page in full instead, which
  // comes back here as a navigation.
});

/** Pages: from the network while it's there (keeping a copy), else the kept copy. */
async function page(request, url) {
  try {
    const response = await fetch(request);
    // Only real pages are kept. A redirect (e.g. to the Cloudflare Access login when the session
    // has run out) goes back to the browser to follow, and isn't kept.
    if (response.ok && response.type === "basic" && isHtml(response)) {
      const copy = response.clone();
      void caches.open(PAGES).then((pages) => pages.put(url.href, copy));
    }
    return response;
  } catch (error) {
    const pages = await caches.open(PAGES);
    const kept =
      (await pages.match(url.href, { ignoreVary: true })) ??
      // e.g. /items?grade=EF when only /items was kept: the screen reads its filters itself.
      (await pages.match(url.href, { ignoreVary: true, ignoreSearch: true })) ??
      (url.pathname === "/" ? await pages.match("/items", { ignoreVary: true }) : undefined) ??
      (await pages.match(OFFLINE_PAGE, { ignoreVary: true }));
    if (kept) return kept;
    throw error;
  }
}

async function asset(request) {
  const assets = await caches.open(ASSETS);
  const kept = await assets.match(request, { ignoreVary: true });
  if (kept) return kept;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") void assets.put(request, response.clone());
  return response;
}

/** Fetches a page and keeps it, with every script and stylesheet it names. */
async function savePage(path) {
  const response = await fetch(path, { credentials: "same-origin", redirect: "manual" });
  if (!response.ok || response.type !== "basic" || !isHtml(response)) return;
  const html = await response.clone().text();
  await (await caches.open(PAGES)).put(new URL(path, self.location.origin).href, response);

  const assets = await caches.open(ASSETS);
  // Scripts and stylesheets appear in the HTML as /_next/static/... URLs, in attributes and in the
  // inline router data (where they may be JSON-escaped).
  const urls = new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s)<>]+/g)].map((match) => match[0]));
  for (const url of urls) {
    if (await assets.match(url)) continue;
    try {
      const asset = await fetch(url, { credentials: "same-origin" });
      if (asset.ok && asset.type === "basic") await assets.put(url, asset);
    } catch {
      // Missing one asset leaves that page incomplete offline; the next save tries again.
    }
  }
}

function isHtml(response) {
  return (response.headers.get("content-type") || "").includes("text/html");
}
