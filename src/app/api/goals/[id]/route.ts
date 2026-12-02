import { deleteGoal, editGoal, getGoal } from "@/goals/goals";
import { goalProblem } from "@/goals/problems";
import { goalEditSchema } from "@/goals/validation";
import { json, parseBody } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

/** A Goal with its progress, every Issue in it, and its Gaps. */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    return json(await getGoal(id));
  } catch (error) {
    return goalProblem(error);
  }
}

/** Renames a Goal, or sets its Minimum grade (`null` clears it). */
export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await parseBody(request, goalEditSchema);
  if (body instanceof Response) return body;
  try {
    return json({ goal: await editGoal(id, body) });
  } catch (error) {
    return goalProblem(error);
  }
}

/** Deletes a Goal. Its Issues and their Items are untouched. */
export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    await deleteGoal(id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return goalProblem(error);
  }
}
