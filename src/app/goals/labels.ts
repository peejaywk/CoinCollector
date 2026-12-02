// Shared wording for the Goals screens.
import type { Gap, GapKind, Goal, GoalIssue } from "@/goals/goals";

export type { Gap, GapKind, Goal, GoalIssue };

/** "3 of 5 filled". */
export function progressLabel(goal: Goal) {
  return `${goal.progress.filled} of ${goal.progress.total} filled`;
}

/** "Missing", "Below Minimum grade (best: VF)", or "Filled (best: EF)". */
export function standingLabel(entry: GoalIssue) {
  if (entry.gap === "missing") return "Missing";
  if (entry.gap === "below_minimum_grade") return `Below Minimum grade (best: ${entry.bestGrade})`;
  return `Filled (best: ${entry.bestGrade})`;
}
