import { addToGoal, getGoal } from "@/goals/goals";
import { goalProblem } from "@/goals/problems";
import { goalAdditionSchema } from "@/goals/validation";
import { json, parseBody } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

/**
 * Adds Issues to a Goal: `{ issueId }` for one Issue, or `{ typeId, yearFrom?, yearTo? }` for every
 * Issue of a Type, optionally within a year range. Returns how many were added, and the Goal.
 */
export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await parseBody(request, goalAdditionSchema);
  if (body instanceof Response) return body;
  try {
    const added = await addToGoal(id, body);
    return json({ added, ...(await getGoal(id)) });
  } catch (error) {
    return goalProblem(error);
  }
}
