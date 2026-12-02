// What the API accepts when the collector records or edits an Item. An edit accepts any subset
// of the same fields; a Slab grade or an Acquisition sent in an edit replaces the whole of it.
// Rules that span fields already stored (a Position needs a Location) are checked by the
// collection module once an edit is merged with what's there.
import { z } from "zod";
import { FINISHES, GRADES, ITEM_STATUSES } from "./grades";

/** Optional text: blank or null clears it. */
function optionalText(label: string, max: number) {
  return z
    .string()
    .trim()
    .max(max, `${label} can be at most ${max} characters`)
    .nullable()
    .transform((value) => (value === "" ? null : value));
}

function requiredText(message: string, label: string, max: number) {
  return z.string(message).trim().min(1, message).max(max, `${label} can be at most ${max} characters`);
}

const gradeSchema = z.enum(GRADES, `A Grade is one of ${GRADES.join(", ")}`);
const finishSchema = z.enum(FINISHES, "A Finish is business_strike, proof or specimen");

const slabGradeSchema = z
  .object({
    company: requiredText("A Slab grade needs its grading company", "The grading company", 100),
    grade: requiredText("A Slab grade needs its grade", "The Slab grade", 20),
    number: optionalText("The slab number", 50).optional(),
  })
  .nullable();

/** A price paid: up to 10 digits before the point and 2 after, sent as a number or a string. */
const priceSchema = z
  .union([z.number(), z.string()], "A price must be a number")
  .transform((value) => String(value).trim())
  .refine((value) => /^\d{1,10}(\.\d{1,2})?$/.test(value), "A price must be 0 or more, with at most 2 decimal places")
  .nullable();

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((value) => value === "" || /^[A-Z]{3}$/.test(value), "A currency is a three-letter code such as GBP")
  .nullable()
  .transform((value) => (value === "" ? null : value));

const dateSchema = z
  .iso.date("An Acquisition date must be a date such as 2024-05-18")
  .nullable();

/** The Acquisition: every part is optional. */
const acquisitionSchema = z
  .object({
    date: dateSchema.optional(),
    source: optionalText("The Acquisition source", 200).optional(),
    price: priceSchema.optional(),
    currency: currencySchema.optional(),
  })
  .nullable();

const uuidOrNull = (message: string) => z.uuid(message).nullable();

const itemFields = z.object({
  grade: gradeSchema,
  finish: finishSchema.optional(),
  slabGrade: slabGradeSchema.optional(),
  acquisition: acquisitionSchema.optional(),
  locationId: uuidOrNull("That Location doesn't exist").optional(),
  position: optionalText("The Position", 200).optional(),
  notes: optionalText("The notes", 5000).optional(),
});

export const itemInputSchema = itemFields;
/** An edit can also move the Item to another Issue. */
export const itemEditSchema = itemFields.partial().extend({ issueId: z.uuid("That Issue doesn't exist").optional() });
export type ItemInput = z.infer<typeof itemInputSchema>;
export type ItemEdit = z.infer<typeof itemEditSchema>;

/**
 * A change of Item status. Leaving the collection (Sold, Swapped or Lost) needs the date it
 * happened; a Sold Item can also record its sale price and currency. Changing back to Owned
 * reverts a status change made by mistake, and clears the date and sale.
 */
export const statusChangeSchema = z
  .object({
    status: z.enum(ITEM_STATUSES, "An Item status is owned, sold, swapped or lost"),
    date: z.iso.date("A status date must be a date such as 2025-03-14").nullable().optional(),
    sale: z
      .object({ price: priceSchema.optional(), currency: currencySchema.optional() })
      .nullable()
      .optional(),
  })
  .superRefine((change, context) => {
    if (change.status === "owned") {
      if (change.date != null) context.addIssue({ code: "custom", message: "An Owned Item has no status date" });
      if (change.sale != null) context.addIssue({ code: "custom", message: "Only a Sold Item can record a sale" });
      return;
    }
    if (change.date == null) {
      context.addIssue({ code: "custom", message: "Say when the Item was sold, swapped or lost" });
    }
    if (change.sale != null && change.status !== "sold") {
      context.addIssue({ code: "custom", message: "Only a Sold Item can record a sale" });
    }
  });
export type StatusChange = z.infer<typeof statusChangeSchema>;

/** Filters for listing Items, read from the query string. Blank parameters are ignored. */
export const itemFilterSchema = z.object({
  typeId: z.uuid("That Type doesn't exist").optional(),
  issuer: z.string().trim().min(1).optional(),
  year: z.coerce.number().int("A year must be a whole number").optional(),
  grade: gradeSchema.optional(),
  locationId: z.uuid("That Location doesn't exist").optional(),
});
export type ItemFilter = z.infer<typeof itemFilterSchema>;
