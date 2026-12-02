// What the API accepts when the collector enters a Type or an Issue by hand. Edits accept any
// subset of the same fields; for an Issue, sending any of its years replaces its dating.
// Rules that span several fields (year ranges, dated or undated) are checked by the
// catalogue module once an edit is merged with what's already stored.
import { z } from "zod";

function requiredText(label: string, max: number) {
  return z
    .string(`A Type needs ${label}`)
    .trim()
    .min(1, `A Type needs ${label}`)
    .max(max, `${capitalise(label)} can be at most ${max} characters`);
}

/** Optional text: blank or null clears it. */
function optionalText(label: string, max: number) {
  return z
    .string()
    .trim()
    .max(max, `${capitalise(label)} can be at most ${max} characters`)
    .nullable()
    .transform((value) => (value === "" ? null : value));
}

function capitalise(text: string) {
  const bare = text.replace(/^(a|an|the) /, "");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
}

const year = z
  .int("A year must be a whole number")
  .min(-9999, "A year must be between -9999 and 9999")
  .max(9999, "A year must be between -9999 and 9999")
  .nullable();

function measurement(label: string) {
  return z.number(`${label} must be a number`).positive(`${label} must be more than 0`).nullable();
}

const typeFields = z.object({
  issuer: requiredText("an issuer", 200),
  title: requiredText("a title", 300),
  denomination: optionalText("the denomination", 100).optional(),
  yearFrom: year.optional(),
  yearTo: year.optional(),
  composition: optionalText("the composition", 200).optional(),
  weightGrams: measurement("Weight").optional(),
  diameterMm: measurement("Diameter").optional(),
  thicknessMm: measurement("Thickness").optional(),
  shape: optionalText("the shape", 100).optional(),
  notes: optionalText("the notes", 5000).optional(),
});

export const typeInputSchema = typeFields;
export const typeEditSchema = typeFields.partial();
export type TypeInput = z.infer<typeof typeInputSchema>;
export type TypeEdit = z.infer<typeof typeEditSchema>;

/** A dated Issue sends `year`. An undated Issue sends `yearFrom` and `yearTo` instead. */
export const issueInputSchema = z.object({
  year: year.optional(),
  yearFrom: year.optional(),
  yearTo: year.optional(),
  mintMark: optionalText("the mint mark", 20).optional(),
  mintage: z
    .int("A mintage must be a whole number")
    .min(0, "A mintage can't be negative")
    .max(Number.MAX_SAFE_INTEGER, "That mintage is too large")
    .nullable()
    .optional(),
  comment: optionalText("the comment", 2000).optional(),
});
export type IssueInput = z.infer<typeof issueInputSchema>;

/** Linking a hand-entered Type to Numista: the N#, found by search or typed in. */
export const linkInputSchema = z.object({
  numistaId: z
    .int("An N# must be a whole number")
    .min(1, "An N# must be a positive whole number")
    .max(2_147_483_647, "That N# is too large"),
});

/** Resolving an Issue Linking couldn't match: keep it, or merge it into a Numista Issue. */
export const resolveInputSchema = z.discriminatedUnion(
  "action",
  [
    z.object({ action: z.literal("keep") }),
    z.object({ action: z.literal("merge"), into: z.string("Say which Issue to merge into") }),
  ],
  { error: 'The action must be "keep" or "merge"' },
);
