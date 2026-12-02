import { listHistory } from "@/collection/items";
import { json } from "@/lib/http";

/** Items that are no longer Owned (Sold, Swapped or Lost), most recently gone first. */
export async function GET() {
  return json({ items: await listHistory() });
}
