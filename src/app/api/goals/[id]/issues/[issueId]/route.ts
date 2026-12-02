import { removeFromGoal } from "@/goals/goals";
import { goalProblem } from "@/goals/problems";

type Context = { params: Promise<{ id: string; issueId: string }> };

/** Takes an Issue out of a Goal. The Issue and its Items are untouched. */
export async function DELETE(_request: Request, { params }: Context) {
  const { id, issueId } = await params;
  try {
    await removeFromGoal(id, issueId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return goalProblem(error);
  }
}
