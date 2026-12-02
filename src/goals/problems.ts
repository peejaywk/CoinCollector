import { problem } from "@/lib/http";
import { GoalNameTaken, GoalNotFound, InvalidGoalChange, IssueNotInGoal } from "./goals";

/** Turns a Goals error into its HTTP response. Anything else is rethrown. */
export function goalProblem(error: unknown): Response {
  if (error instanceof GoalNotFound || error instanceof IssueNotInGoal) return problem(404, error.message);
  if (error instanceof GoalNameTaken) return problem(409, error.message);
  if (error instanceof InvalidGoalChange) return problem(400, error.message);
  throw error;
}
