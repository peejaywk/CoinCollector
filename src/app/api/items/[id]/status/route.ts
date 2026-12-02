import { changeStatus } from "@/collection/items";
import { collectionProblem } from "@/collection/problems";
import { statusChangeSchema } from "@/collection/validation";
import { json, parseBody } from "@/lib/http";

/**
 * Changes an Item's status, e.g. `{ "status": "sold", "date": "2025-03-14", "sale": { "price": 15,
 * "currency": "GBP" } }`, or `{ "status": "owned" }` to revert a change made by mistake.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await parseBody(request, statusChangeSchema);
  if (body instanceof Response) return body;
  try {
    return json({ item: await changeStatus(id, body) });
  } catch (error) {
    return collectionProblem(error);
  }
}
