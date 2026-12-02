// The web app manifest, which makes the app installable to a phone's home screen. Served from a
// route rather than Next.js's manifest convention, whose <link> can't ask for credentials (see
// the layout). Like every path, it's behind the Cloudflare Access check.
export const dynamic = "force-static";

export function GET() {
  return Response.json(
    {
      name: "CoinCollector",
      short_name: "Coins",
      description: "A private catalogue of one collector's coins",
      id: "/",
      // The collection is what's wanted at a coin fair, and it opens offline.
      start_url: "/items",
      scope: "/",
      display: "standalone",
      orientation: "any",
      background_color: "#fafaf7",
      theme_color: "#8a6d1d",
      icons: [
        { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
