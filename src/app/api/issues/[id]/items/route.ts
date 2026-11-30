import { addItem } from "@/collection/items";
import { collectionProblem } from "@/collection/problems";
import { itemInputSchema } from "@/collection/validation";
import { json, parseBody } from "@/lib/http";

/** Records an Item (a physical coin) against this Issue. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await parseBody(request, itemInputSchema);
  if (body instanceof Response) return body;
  try {
    return json({ item: await addItem(id, body) }, 201);
  } catch (error) {
    return collectionProblem(error);
  }
}
