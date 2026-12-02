import { getOfflineCopy } from "@/offline/offline-copy";

/**
 * The saved copy for reading offline: Owned Items, Locations, and every Goal with its Gaps, with
 * the time it was taken. The app stores it on the device itself (in Cache Storage), so the HTTP
 * cache mustn't keep a second, stale copy.
 */
export async function GET() {
  return Response.json(await getOfflineCopy(), { headers: { "cache-control": "no-store" } });
}
