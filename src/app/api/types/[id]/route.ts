import { deleteType, editType, getType } from "@/catalogue/catalogue";
import { catalogueProblem } from "@/catalogue/problems";
import { typeEditSchema } from "@/catalogue/validation";
import { json, parseBody } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

/** A Type with its Issues. */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    return json(await getType(id));
  } catch (error) {
    return catalogueProblem(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await parseBody(request, typeEditSchema);
  if (body instanceof Response) return body;
  try {
    return json({ type: await editType(id, body) });
  } catch (error) {
    return catalogueProblem(error);
  }
}

/** Deletes a Type and its Issues. */
export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    await deleteType(id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return catalogueProblem(error);
  }
}
