import { deleteIssue, editIssue, getIssue } from "@/catalogue/catalogue";
import { catalogueProblem } from "@/catalogue/problems";
import { issueInputSchema } from "@/catalogue/validation";
import { json, parseBody } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

/** An Issue with the Type it belongs to. */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    return json(await getIssue(id));
  } catch (error) {
    return catalogueProblem(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await parseBody(request, issueInputSchema);
  if (body instanceof Response) return body;
  try {
    return json({ issue: await editIssue(id, body) });
  } catch (error) {
    return catalogueProblem(error);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    await deleteIssue(id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return catalogueProblem(error);
  }
}
