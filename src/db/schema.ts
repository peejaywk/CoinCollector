import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  doublePrecision,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { FINISHES, GRADES, ITEM_STATUSES } from "../collection/grades";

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
    /**
     * When a refresh found that Numista no longer lists this Issue. It's kept, rather than deleted,
     * because it still has Items. Null while Numista lists it, and always null for hand-added Issues.
     */
    removedFromNumistaAt: timestamp("removed_from_numista_at", { withTimezone: true }),
    /**
     * When Linking its Type to Numista couldn't match this hand-added Issue to one of Numista's.
     * It's kept, listed for the collector to resolve (merge into a Numista Issue, or keep), and
     * cleared once they do. Always null for Issues from Numista.
     */
    unmatchedOnLinkAt: timestamp("unmatched_on_link_at", { withTimezone: true }),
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
    check(
      "issues_unmatched_only_hand_entered",
      sql`${table.unmatchedOnLinkAt} IS NULL OR ${table.origin} = 'hand_entered'`,
    ),
  ],
);

/** The seven-step Grade scale, lowest first. The enum's order is what "at or above" compares. */
export const grade = pgEnum("grade", GRADES);

/** How an Item was struck. Separate from its Grade. */
export const finish = pgEnum("finish", FINISHES);

/** Whether an Item is Owned or has left the collection (Sold, Swapped or Lost). */
export const itemStatus = pgEnum("item_status", ITEM_STATUSES);

export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Every Item belongs to exactly one Issue. An Issue (or Type) with Items can't be deleted. */
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "restrict" }),
    grade: grade("grade").notNull(),
    finish: finish("finish").notNull(),
    // An optional Slab grade: all three columns are empty, or it has at least a company and a grade.
    slabCompany: text("slab_company"),
    slabGrade: text("slab_grade"),
    slabNumber: text("slab_number"),
    /** A Location that holds Items can't be deleted: they have to be moved first. */
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "restrict" }),
    position: text("position"),
    // The Acquisition. Every part is optional, and a price keeps its own currency.
    acquiredOn: date("acquired_on"),
    acquisitionSource: text("acquisition_source"),
    price: numeric("price", { precision: 12, scale: 2 }),
    currency: text("currency"),
    notes: text("notes"),
    // Item status. Every Item starts Owned. One that has left the collection has the date it left,
    // and a Sold one can record what it sold for, in its own currency.
    status: itemStatus("status").notNull().default("owned"),
    statusDate: date("status_date"),
    salePrice: numeric("sale_price", { precision: 12, scale: 2 }),
    saleCurrency: text("sale_currency"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("items_issue_id").on(table.issueId),
    index("items_status").on(table.status),
    index("items_location_id").on(table.locationId),
    check(
      "items_slab_grade_complete",
      sql`(${table.slabCompany} IS NULL AND ${table.slabGrade} IS NULL AND ${table.slabNumber} IS NULL)
        OR (${table.slabCompany} IS NOT NULL AND ${table.slabGrade} IS NOT NULL)`,
    ),
    check("items_position_needs_location", sql`${table.position} IS NULL OR ${table.locationId} IS NOT NULL`),
    check("items_price_not_negative", sql`${table.price} IS NULL OR ${table.price} >= 0`),
    check("items_currency_code", sql`${table.currency} IS NULL OR ${table.currency} ~ '^[A-Z]{3}$'`),
    check(
      "items_status_date",
      sql`(${table.status} = 'owned') = (${table.statusDate} IS NULL)`,
    ),
    check(
      "items_sale_only_when_sold",
      sql`${table.status} = 'sold' OR (${table.salePrice} IS NULL AND ${table.saleCurrency} IS NULL)`,
    ),
    check("items_sale_price_not_negative", sql`${table.salePrice} IS NULL OR ${table.salePrice} >= 0`),
    check("items_sale_currency_code", sql`${table.saleCurrency} IS NULL OR ${table.saleCurrency} ~ '^[A-Z]{3}$'`),
  ],
);

/** An Item photo: the collector's own photo of an Item. The image is in the photo bucket under `objectKey`. */
export const itemPhotos = pgTable(
  "item_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /**
     * Deleting an Item deletes its photo rows. The app deletes the objects from the bucket first
     * (src/collection/items.ts), so this only tidies up the rows.
     */
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    objectKey: text("object_key").notNull().unique(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("item_photos_item_id").on(table.itemId),
    check("item_photos_size_positive", sql`${table.sizeBytes} > 0`),
  ],
);

/**
 * A Goal: a named list of Issues the collector aims to own. With a Minimum grade, only an Owned
 * Item at or above it fills an Issue's place. Goals are lightweight: deleting one never touches Items.
 */
export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    minimumGrade: grade("minimum_grade"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Goal names are unique regardless of case, like Location names.
  (table) => [uniqueIndex("goals_name_unique").on(sql`lower(${table.name})`)],
);

/**
 * Which Issues are in which Goals. An Issue can be in several Goals. Deleting a Goal, or an Issue,
 * removes its memberships and nothing else.
 */
export const goalIssues = pgTable(
  "goal_issues",
  {
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.goalId, table.issueId] }), index("goal_issues_issue_id").on(table.issueId)],
);

/**
 * Requests sent to Numista's API, per calendar month (UTC), for the monthly quota metric. Kept in
 * the database so the count survives restarts and is shared by every replica.
 */
export const numistaUsage = pgTable("numista_usage", {
  /** The first day of the month. */
  month: date("month").primaryKey(),
  requests: integer("requests").notNull().default(0),
});
