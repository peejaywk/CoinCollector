import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const locations = pgTable(
  "locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Location names are unique regardless of case: "Album 2" and "album 2" are the same place.
  (table) => [uniqueIndex("locations_name_unique").on(sql`lower(${table.name})`)],
);

/** Where a Type or an Issue came from: imported from Numista, or entered by hand. */
export const origin = pgEnum("origin", ["numista", "hand_entered"]);

export const types = pgTable(
  "types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    origin: origin("origin").notNull(),
    /** The Numista number (N#). Set on import or by Linking; a given N# appears at most once. */
    numistaId: integer("numista_id"),
    issuer: text("issuer").notNull(),
    title: text("title").notNull(),
    denomination: text("denomination"),
    yearFrom: integer("year_from"),
    yearTo: integer("year_to"),
    composition: text("composition"),
    weightGrams: doublePrecision("weight_grams"),
    diameterMm: doublePrecision("diameter_mm"),
    thicknessMm: doublePrecision("thickness_mm"),
    shape: text("shape"),
    notes: text("notes"),
    // Numista's photos are linked, never copied, and each carries its owner's copyright (ADR 0001).
    obverseImageUrl: text("obverse_image_url"),
    obverseThumbnailUrl: text("obverse_thumbnail_url"),
    obverseCopyright: text("obverse_copyright"),
    obverseCopyrightUrl: text("obverse_copyright_url"),
    obverseLicenceName: text("obverse_licence_name"),
    obverseLicenceUrl: text("obverse_licence_url"),
    reverseImageUrl: text("reverse_image_url"),
    reverseThumbnailUrl: text("reverse_thumbnail_url"),
    reverseCopyright: text("reverse_copyright"),
    reverseCopyrightUrl: text("reverse_copyright_url"),
    reverseLicenceName: text("reverse_licence_name"),
    reverseLicenceUrl: text("reverse_licence_url"),
    /** When the Type was last imported or refreshed from Numista. Null for hand-entered Types. */
    lastRefreshedAt: timestamp("last_refreshed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("types_numista_id_unique").on(table.numistaId),
    index("types_issuer").on(table.issuer),
    check(
      "types_year_range",
      sql`${table.yearFrom} IS NULL OR ${table.yearTo} IS NULL OR ${table.yearFrom} <= ${table.yearTo}`,
    ),
  ],
);

export const issues = pgTable(
  "issues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    typeId: uuid("type_id")
      .notNull()
      .references(() => types.id, { onDelete: "cascade" }),
    /** An Issue has its own Origin, so hand-added Issues under a Numista Type survive refresh. */
    origin: origin("origin").notNull(),
    /** Numista's id for this Issue, kept for Issues that came from Numista. */
    numistaIssueId: integer("numista_issue_id"),
    /** A dated Issue has a year. An undated Issue has a year range instead. */
    year: integer("year"),
    yearFrom: integer("year_from"),
    yearTo: integer("year_to"),
    mintMark: text("mint_mark"),
    mintage: bigint("mintage", { mode: "number" }),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("issues_type_id").on(table.typeId),
    uniqueIndex("issues_numista_issue_id_unique").on(table.numistaIssueId),
    check(
      "issues_dated_or_undated",
      sql`(${table.year} IS NOT NULL AND ${table.yearFrom} IS NULL AND ${table.yearTo} IS NULL)
        OR (${table.year} IS NULL AND ${table.yearFrom} IS NOT NULL AND ${table.yearTo} IS NOT NULL
          AND ${table.yearFrom} <= ${table.yearTo})`,
    ),
    check("issues_mintage_not_negative", sql`${table.mintage} IS NULL OR ${table.mintage} >= 0`),
  ],
);
