import { createGoal, listGoals } from "@/goals/goals";
import { goalProblem } from "@/goals/problems";
import { goalInputSchema } from "@/goals/validation";
import { json, parseBody } from "@/lib/http";

/** Every Goal with its progress. */
export async function GET() {
  return json({ goals: await listGoals() });
}

/** Creates a Goal, `{ name, minimumGrade? }`. It starts with no Issues. */
export async function POST(request: Request) {
  const body = await parseBody(request, goalInputSchema);
  if (body instanceof Response) return body;
  try {
    return json({ goal: await createGoal(body) }, 201);
  } catch (error) {
    return goalProblem(error);
  }
}
