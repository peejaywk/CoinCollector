// What the API accepts when the collector creates or changes a Goal, or changes which Issues are in it.
import { z } from "zod";
import { GRADES } from "@/collection/grades";

export const goalNameSchema = z
  .string("A Goal needs a name")
  .trim()
  .min(1, "A Goal needs a name")
  .max(100, "A Goal name can be at most 100 characters");

/** A Minimum grade, or null for none: then any Owned Item fills an Issue's place. */
const minimumGradeSchema = z.enum(GRADES, `A Minimum grade is one of ${GRADES.join(", ")}`).nullable();

export const goalInputSchema = z.object({
  name: goalNameSchema,
  minimumGrade: minimumGradeSchema.optional(),
});
export type GoalInput = z.infer<typeof goalInputSchema>;

/** Rename a Goal, set its Minimum grade, or clear it with null. */
export const goalEditSchema = goalInputSchema.partial();
export type GoalEdit = z.infer<typeof goalEditSchema>;

const year = z.int("A year must be a whole number").min(-9999, "That year is too early").max(9999, "That year is too late");

/**
 * Issues to add to a Goal: one Issue (`issueId`), or every Issue of a Type (`typeId`), optionally
 * only those within a year range (`yearFrom`, `yearTo`, each optional).
 */
export const goalAdditionSchema = z
  .object({
    issueId: z.uuid("That Issue doesn't exist").optional(),
    typeId: z.uuid("That Type doesn't exist").optional(),
    yearFrom: year.nullable().optional(),
    yearTo: year.nullable().optional(),
  })
  .refine((body) => (body.issueId === undefined) !== (body.typeId === undefined), {
    message: "Add either one Issue (issueId) or the Issues of a Type (typeId)",
  })
  .refine((body) => body.typeId !== undefined || (body.yearFrom == null && body.yearTo == null), {
    message: "A year range only applies when adding the Issues of a Type",
  })
  .refine((body) => body.yearFrom == null || body.yearTo == null || body.yearFrom <= body.yearTo, {
    message: "The year range can't end before it starts",
  });
export type GoalAddition = z.infer<typeof goalAdditionSchema>;
