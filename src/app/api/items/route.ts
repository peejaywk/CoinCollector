import { listItems } from "@/collection/items";
import { itemFilterSchema } from "@/collection/validation";
import { json, problem } from "@/lib/http";

/**
 * Lists Items, filtered by any of `typeId`, `issuer`, `year`, `grade` and `locationId`,
 * e.g. `/api/items?issuer=United Kingdom&grade=EF`.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const raw = Object.fromEntries([...params].filter(([, value]) => value.trim() !== ""));
  const filter = itemFilterSchema.safeParse(raw);
  if (!filter.success) return problem(400, filter.error.issues[0]?.message ?? "Invalid filter");
  return json({ items: await listItems(filter.data) });
}
