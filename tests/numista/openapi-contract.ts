// The parts of Numista's published OpenAPI schema (API v3, spec version 3.36.4, from
// https://en.numista.com/api/doc/) that CoinCollector calls, written out by hand as zod schemas.
// Numista doesn't state a licence for its API documentation, so the spec itself isn't copied
// into this repo; this is our own description of the same response shapes.
//
// Every hand-written response the adapter tests use must pass these schemas. They're strict:
// a fixture may only use properties the published schema defines, with the types and required
// properties it gives, so the fixtures can't drift into shapes Numista never sends.
import { z } from "zod";

const objectType = z.strictObject({ id: z.int(), name: z.string() });
const issuer = z.strictObject({ code: z.string(), name: z.string() });
const category = z.enum(["coin", "banknote", "exonumia"]);

const reference = z.strictObject({
  catalogue: z.strictObject({ id: z.int(), code: z.string() }),
  number: z.string(),
});

const coinSide = z.strictObject({
  engravers: z.array(z.string()).optional(),
  designers: z.array(z.string()).optional(),
  description: z.string().optional(),
  lettering: z.string().optional(),
  lettering_scripts: z.array(z.strictObject({ name: z.string() })).optional(),
  unabridged_legend: z.string().optional(),
  lettering_translation: z.string().optional(),
  picture: z.string().optional(),
  thumbnail: z.string().optional(),
  picture_copyright: z.string().optional(),
  picture_copyright_url: z.string().optional(),
  picture_license_name: z.string().optional(),
  picture_license_url: z.string().optional(),
});

const idName = z.strictObject({ id: z.int(), name: z.string() });

/** `#/components/schemas/error`: the body of every error response. */
export const errorSchema = z.strictObject({ error_message: z.string() });

/** GET /types: 200 */
export const searchTypesSchema = z.strictObject({
  count: z.int(),
  types: z.array(
    z.strictObject({
      id: z.int(),
      title: z.string(),
      object_type: objectType.optional(),
      issuer: issuer.optional(),
      min_year: z.int().optional(),
      max_year: z.int().optional(),
      obverse_thumbnail: z.string().optional(),
      reverse_thumbnail: z.string().optional(),
      category: category.optional(),
    }),
  ),
});

/** GET /types/{type_id}: 200, `#/components/schemas/type` */
export const typeSchema = z.strictObject({
  id: z.int(),
  url: z.string().optional(),
  title: z.string(),
  object_type: objectType.optional(),
  issuer: issuer.optional(),
  issuing_entity: z.strictObject({ id: z.int(), name: z.string(), wikidata_id: z.string().optional() }).optional(),
  secondary_issuing_entity: z
    .strictObject({ id: z.int(), name: z.string(), wikidata_id: z.string().optional() })
    .optional(),
  min_year: z.int().optional(),
  max_year: z.int().optional(),
  value: z
    .strictObject({
      text: z.string().optional(),
      numeric_value: z.number().optional(),
      numerator: z.int().optional(),
      denominator: z.int().optional(),
      currency: z.strictObject({ id: z.int(), name: z.string(), full_name: z.string() }).optional(),
    })
    .optional(),
  ruler: z
    .array(
      z.strictObject({
        id: z.int(),
        name: z.string(),
        wikidata_id: z.string().optional(),
        nomisma_id: z.string().optional(),
        group: idName.optional(),
      }),
    )
    .optional(),
  demonetization: z
    .strictObject({ is_demonetized: z.boolean(), demonetization_date: z.iso.date().optional() })
    .optional(),
  shape: z.string().optional(),
  composition: z.strictObject({ text: z.string().optional() }).optional(),
  technique: z.strictObject({ text: z.string().optional() }).optional(),
  weight: z.number().optional(),
  size: z.number().optional(),
  size2: z.number().optional(),
  thickness: z.number().optional(),
  orientation: z.enum(["coin", "medal", "variable", "three", "nine"]).optional(),
  obverse: coinSide.optional(),
  reverse: coinSide.optional(),
  edge: coinSide.optional(),
  watermark: coinSide.optional(),
  mints: z.array(idName).optional(),
  printers: z.array(idName).optional(),
  series: z.string().optional(),
  commemorated_topic: z.string().optional(),
  comments: z.string().optional(),
  related_types: z
    .array(
      z.strictObject({
        id: z.int(),
        title: z.string(),
        category: category.optional(),
        issuer: issuer.optional(),
        min_year: z.int().optional(),
        max_year: z.int().optional(),
      }),
    )
    .optional(),
  tags: z.array(z.string()).optional(),
  references: z.array(reference).optional(),
  category: category.optional(),
  type: z.string().optional(),
});

/** GET /types/{type_id}/issues: 200, an array of `#/components/schemas/issue` */
export const issuesSchema = z.array(
  z.strictObject({
    id: z.int(),
    is_dated: z.boolean().optional(),
    year: z.int().optional(),
    gregorian_year: z.int().optional(),
    month: z.int().min(1).max(12).optional(),
    day: z.int().min(1).max(31).optional(),
    min_year: z.int().optional(),
    max_year: z.int().optional(),
    mint_letter: z.string().optional(),
    marks: z
      .array(
        z.strictObject({
          id: z.int(),
          title: z.string().optional(),
          picture: z.string().optional(),
          letters: z.string().optional(),
        }),
      )
      .optional(),
    signatures: z
      .array(
        z.strictObject({
          signer_name: z.string(),
          signer_title: z.string().optional(),
          picture: z.string().optional(),
        }),
      )
      .optional(),
    mintage: z.int().optional(),
    references: z.array(reference).optional(),
    comment: z.string().optional(),
  }),
);

/** GET /catalogues: 200 */
export const cataloguesSchema = z.strictObject({
  count: z.int(),
  catalogues: z.array(
    z.strictObject({
      id: z.int(),
      code: z.string(),
      title: z.string(),
      author: z.string(),
      publisher: z.string(),
      isbn13: z.string().optional(),
    }),
  ),
});
