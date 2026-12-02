// Goals and Gaps. A Goal is a named list of Issues the collector aims to own, optionally with a
// Minimum grade. An Issue in a Goal is a Gap unless it has at least one Owned Item whose Grade is
// at or above the Minimum grade; with no Minimum grade, any Owned Item fills it. Gaps are never
// stored: they're worked out from the Items on every read, so adding, regrading, moving an Item
// or changing its status shows up at once.
import { and, asc, eq, gte, inArray, isNull, lte, max, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { ItemIssue } from "@/collection/items";
import { GRADES, type Grade } from "@/collection/grades";
import { getDb } from "@/db/client";
import { goalIssues, goals, issues, items, types } from "@/db/schema";
import type { GoalAddition, GoalEdit, GoalInput } from "./validation";

/** Why an Issue is a Gap: no Owned Item at all, or Owned Items only below the Minimum grade. */
export type GapKind = "missing" | "below_minimum_grade";

export type GoalProgress = {
  /** How many of the Goal's Issues are filled. */
  filled: number;
  /** How many Issues are in the Goal. */
  total: number;
};

export type Goal = {
  id: string;
  name: string;
  /** The lowest Grade that fills an Issue's place, or null: then any Owned Item does. */
  minimumGrade: Grade | null;
  progress: GoalProgress;
};

/** An Issue in a Goal and how it stands. */
export type GoalIssue = {
  issue: ItemIssue;
  /** The best Grade among the Issue's Owned Items, or null when none is Owned. */
  bestGrade: Grade | null;
  /** Null when the Issue is filled. */
  gap: GapKind | null;
};

export type Gap = GoalIssue & { gap: GapKind };

export class GoalNotFound extends Error {
  constructor() {
    super("Goal not found");
  }
}

export class GoalNameTaken extends Error {
  constructor(name: string) {
    super(`There is already a Goal called "${name}"`);
  }
}

/** An addition or removal that doesn't make sense, e.g. an Issue that doesn't exist. */
export class InvalidGoalChange extends Error {}

export class IssueNotInGoal extends Error {
  constructor() {
    super("That Issue isn't in this Goal");
  }
}

// Reading

export async function listGoals(): Promise<Goal[]> {
  const rows = await getDb()
    .select({ id: goals.id, name: goals.name, minimumGrade: goals.minimumGrade })
    .from(goals)
    .orderBy(asc(sql`lower(${goals.name})`), asc(goals.createdAt));
  const standings = await issueStandings(rows.map((row) => row.id));
  return rows.map((row) => {
    const mine = standings.filter((standing) => standing.goalId === row.id);
    return { ...row, progress: progress(mine.map((standing) => gapKind(standing.bestGrade, row.minimumGrade))) };
  });
}

/** A Goal with every Issue in it, as a catalogue orders them, and its Gaps. */
export async function getGoal(id: string): Promise<{ goal: Goal; issues: GoalIssue[]; gaps: Gap[] }> {
  const row = await findGoal(id);
  const goalIssueList = (await issueStandings([row.id])).map(
    ({ issue, bestGrade }): GoalIssue => ({ issue, bestGrade, gap: gapKind(bestGrade, row.minimumGrade) }),
  );
  return {
    goal: { ...row, progress: progress(goalIssueList.map((goalIssue) => goalIssue.gap)) },
    issues: goalIssueList,
    gaps: goalIssueList.filter((goalIssue): goalIssue is Gap => goalIssue.gap !== null),
  };
}

// Writing

export async function createGoal(input: GoalInput): Promise<Goal> {
  try {
    const [created] = await getDb()
      .insert(goals)
      .values({ name: input.name, minimumGrade: input.minimumGrade ?? null })
      .returning({ id: goals.id });
    return (await getGoal(created.id)).goal;
  } catch (error) {
    throw translateError(error, input.name);
  }
}

/** Renames a Goal, or sets or clears its Minimum grade. */
export async function editGoal(id: string, edit: GoalEdit): Promise<Goal> {
  if (!isUuid(id)) throw new GoalNotFound();
  try {
    const updated = await getDb()
      .update(goals)
      .set({ name: edit.name, minimumGrade: edit.minimumGrade, updatedAt: new Date() })
      .where(eq(goals.id, id))
      .returning({ id: goals.id });
    if (updated.length === 0) throw new GoalNotFound();
  } catch (error) {
    throw translateError(error, edit.name ?? "");
  }
  return (await getGoal(id)).goal;
}

/** Deletes a Goal and its list of Issues. Items, Issues and other Goals are untouched. */
export async function deleteGoal(id: string): Promise<void> {
  if (!isUuid(id)) throw new GoalNotFound();
  const deleted = await getDb().delete(goals).where(eq(goals.id, id)).returning({ id: goals.id });
  if (deleted.length === 0) throw new GoalNotFound();
}

/**
 * Adds one Issue, or every Issue of a Type, to a Goal. A year range keeps dated Issues struck in
 * it and undated Issues whose whole range lies within it. Issues already in the Goal stay as they
 * are. Returns how many Issues were added.
 */
export async function addToGoal(id: string, addition: GoalAddition): Promise<number> {
  await findGoal(id);
  try {
    if (addition.issueId !== undefined) {
      const [issue] = await getDb().select({ id: issues.id }).from(issues).where(eq(issues.id, addition.issueId));
      if (!issue) throw new InvalidGoalChange("That Issue doesn't exist");
      const added = await getDb()
        .insert(goalIssues)
        .values({ goalId: id, issueId: issue.id })
        .onConflictDoNothing()
        .returning({ issueId: goalIssues.issueId });
      return added.length;
    }
    const typeId = addition.typeId!;
    const [type] = await getDb().select({ id: types.id }).from(types).where(eq(types.id, typeId));
    if (!type) throw new InvalidGoalChange("That Type doesn't exist");
    const conditions: SQL[] = [eq(issues.typeId, typeId)];
    const from = addition.yearFrom ?? null;
    const to = addition.yearTo ?? null;
    if (from !== null) conditions.push(or(gte(issues.year, from), and(isNull(issues.year), gte(issues.yearFrom, from)))!);
    if (to !== null) conditions.push(or(lte(issues.year, to), and(isNull(issues.year), lte(issues.yearTo, to)))!);
    const added = await getDb()
      .insert(goalIssues)
      .select(
        getDb()
          .select({ goalId: sql<string>`${id}::uuid`.as("goal_id"), issueId: issues.id, createdAt: sql<Date>`now()`.as("created_at") })
          .from(issues)
          .where(and(...conditions)),
      )
      .onConflictDoNothing()
      .returning({ issueId: goalIssues.issueId });
    return added.length;
  } catch (error) {
    // The Goal, Issue or Type was deleted in the meantime.
    if (databaseCode(error) === "23503") throw new GoalNotFound();
    throw error;
  }
}

/** Takes an Issue out of a Goal. The Issue and its Items are untouched. */
export async function removeFromGoal(id: string, issueId: string): Promise<void> {
  await findGoal(id);
  if (!isUuid(issueId)) throw new IssueNotInGoal();
  const removed = await getDb()
    .delete(goalIssues)
    .where(and(eq(goalIssues.goalId, id), eq(goalIssues.issueId, issueId)))
    .returning({ issueId: goalIssues.issueId });
  if (removed.length === 0) throw new IssueNotInGoal();
}

// Rules

/**
 * An Issue is filled when its best Owned Item is at or above the Minimum grade (with none set,
 * when any Item is Owned). Otherwise it's a Gap: missing, or owned only below the Minimum grade.
 */
function gapKind(bestGrade: Grade | null, minimumGrade: Grade | null): GapKind | null {
  if (bestGrade === null) return "missing";
  if (minimumGrade !== null && GRADES.indexOf(bestGrade) < GRADES.indexOf(minimumGrade)) return "below_minimum_grade";
  return null;
}

function progress(gapKinds: Array<GapKind | null>): GoalProgress {
  return { filled: gapKinds.filter((kind) => kind === null).length, total: gapKinds.length };
}

/** Each Issue in the given Goals, with the best Grade among its Owned Items. */
async function issueStandings(goalIds: string[]) {
  if (goalIds.length === 0) return [];
  const rows = await getDb()
    .select({
      goalId: goalIssues.goalId,
      issue: {
        id: issues.id,
        year: issues.year,
        yearFrom: issues.yearFrom,
        yearTo: issues.yearTo,
        mintMark: issues.mintMark,
      },
      type: { id: types.id, issuer: types.issuer, title: types.title, denomination: types.denomination },
      // Grades are an ordered enum, so the highest is the best. Only Owned Items are joined.
      bestGrade: max(items.grade),
    })
    .from(goalIssues)
    .innerJoin(issues, eq(issues.id, goalIssues.issueId))
    .innerJoin(types, eq(types.id, issues.typeId))
    .leftJoin(items, and(eq(items.issueId, issues.id), eq(items.status, "owned")))
    .where(inArray(goalIssues.goalId, goalIds))
    .groupBy(goalIssues.goalId, issues.id, types.id)
    .orderBy(
      asc(sql`lower(${types.issuer})`),
      asc(sql`lower(${types.title})`),
      asc(sql`coalesce(${issues.year}, ${issues.yearFrom})`),
      sql`${issues.year} ASC NULLS LAST`,
      sql`${issues.mintMark} ASC NULLS FIRST`,
      asc(issues.id),
    );
  return rows.map((row) => ({
    goalId: row.goalId,
    issue: { ...row.issue, dated: row.issue.year !== null, type: row.type } satisfies ItemIssue,
    bestGrade: row.bestGrade,
  }));
}

async function findGoal(id: string) {
  if (!isUuid(id)) throw new GoalNotFound();
  const [row] = await getDb()
    .select({ id: goals.id, name: goals.name, minimumGrade: goals.minimumGrade })
    .from(goals)
    .where(eq(goals.id, id));
  if (!row) throw new GoalNotFound();
  return row;
}

function databaseCode(error: unknown): unknown {
  const cause = error instanceof Error && "cause" in error ? error.cause : error;
  return typeof cause === "object" && cause !== null && "code" in cause ? cause.code : undefined;
}

function translateError(error: unknown, name: string): unknown {
  return databaseCode(error) === "23505" ? new GoalNameTaken(name) : error;
}

function isUuid(value: string) {
  return z.uuid().safeParse(value).success;
}
