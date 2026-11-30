import { deleteItem, editItem, getItem } from "@/collection/items";
import { collectionProblem } from "@/collection/problems";
import { itemEditSchema } from "@/collection/validation";
import { json, parseBody } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

/** An Item with its Issue, Type and Location. */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    return json({ item: await getItem(id) });
  } catch (error) {
    return collectionProblem(error);
  }
}

/** Edits an Item. Sending `issueId` moves it to another Issue. */
export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await parseBody(request, itemEditSchema);
  if (body instanceof Response) return body;
  try {
    return json({ item: await editItem(id, body) });
  } catch (error) {
    return collectionProblem(error);
  }
}

/** Deletes an Item entered by mistake. */
export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    await deleteItem(id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return collectionProblem(error);
  }
}
