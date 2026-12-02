// The catalogue: Types, their Issues and where they came from (their Origin).
// Types and Issues are entered by hand here, or imported from Numista (./numista-import.ts).
// What came from Numista is read-only, but the collector can add their own Issues to any Type.
import { and, asc, count, eq, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { issues, items, types } from "@/db/schema";
import type { IssueInput, TypeEdit, TypeInput } from "./validation";

export type Origin = "numista" | "hand_entered";

/** A Numista photo, linked rather than copied, with the credit its owner requires. */
export type TypeImage = {
  url: string;
  thumbnailUrl: string | null;
  copyright: string | null;
  copyrightUrl: string | null;
  licenceName: string | null;
  licenceUrl: string | null;
};

export type CatalogueType = {
  id: string;
  origin: Origin;
  numistaId: number | null;
  issuer: string;
  title: string;
  denomination: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  composition: string | null;
  weightGrams: number | null;
  diameterMm: number | null;
  thicknessMm: number | null;
  shape: string | null;
  notes: string | null;
  images: { obverse: TypeImage | null; reverse: TypeImage | null };
  lastRefreshedAt: Date | null;
  issueCount: number;
  /** How many Owned Items the collector has of this Type, across all its Issues. */
  itemCount: number;
};

export type Issue = {
  id: string;
  typeId: string;
  origin: Origin;
  /** Numista's id for an Issue imported from Numista. */
  numistaIssueId: number | null;
  dated: boolean;
  year: number | null;
  yearFrom: number | null;
  yearTo: number | null;
  mintMark: string | null;
  mintage: number | null;
  comment: string | null;
  /**
   * When a refresh found Numista no longer lists this imported Issue. It was kept because it has
   * Items; once they're moved, the collector can delete it. Null otherwise.
   */
  removedFromNumistaAt: Date | null;
  /**
   * When Linking the Type to Numista couldn't match this hand-added Issue to one of Numista's.
   * Null once the collector has resolved it (merged it into a Numista Issue, or kept it), and
   * for every other Issue.
   */
  unmatchedOnLinkAt: Date | null;
  /** How many Owned Items the collector has of this Issue. */
  itemCount: number;
};

export type Issuer = { name: string; typeCount: number };

export class TypeNotFound extends Error {
  constructor() {
    super("Type not found");
  }
}

export class IssueNotFound extends Error {
  constructor() {
    super("Issue not found");
  }
}

/** A Type or Issue that came from Numista: its fields stay as Numista has them. */
export class ImportedReadOnly extends Error {}

/** A Type or Issue that still has Items, which would be orphaned by deleting it. */
export class HasItems extends Error {
  constructor(what: "Type" | "Issue", itemTotal: number) {
    const items = itemTotal === 1 ? "1 Item" : `${itemTotal} Items`;
    super(`This ${what} has ${items}. Move ${itemTotal === 1 ? "it" : "them"} to another Issue or delete ${itemTotal === 1 ? "it" : "them"} first`);
  }
}

/** A Type or Issue whose fields don't make sense together, e.g. a year range that ends before it starts. */
export class InvalidCatalogueEntry extends Error {}

// Reading

// Written out in full: Drizzle leaves column names unqualified inside a subquery like this one.
const issueCount = sql<number>`(SELECT count(*) FROM issues WHERE issues.type_id = types.id)::int`;
// Only Owned Items count as the collection.
const typeItemCount = sql<number>`(SELECT count(*) FROM items JOIN issues ON issues.id = items.issue_id
  WHERE issues.type_id = types.id AND items.status = 'owned')::int`;
const issueItemCount = sql<number>`(SELECT count(*) FROM items
  WHERE items.issue_id = issues.id AND items.status = 'owned')::int`;

export async function listIssuers(): Promise<Issuer[]> {
  return getDb()
    .select({ name: types.issuer, typeCount: count() })
    .from(types)
    .groupBy(types.issuer)
    .orderBy(asc(sql`lower(${types.issuer})`), asc(types.issuer));
}

/** Every Type, or only one issuer's, by title and then by first year. */
export async function listTypes(filter: { issuer?: string } = {}): Promise<CatalogueType[]> {
  const rows = await getDb()
    .select({ type: types, issueCount, itemCount: typeItemCount })
    .from(types)
    .where(filter.issuer === undefined ? undefined : eq(types.issuer, filter.issuer))
    .orderBy(asc(sql`lower(${types.title})`), sql`${types.yearFrom} ASC NULLS LAST`, asc(types.createdAt));
  return rows.map((row) => toType(row.type, row.issueCount, row.itemCount));
}

export async function getType(id: string): Promise<{ type: CatalogueType; issues: Issue[] }> {
  if (!isUuid(id)) throw new TypeNotFound();
  const db = getDb();
  const [row] = await db
    .select({ type: types, issueCount, itemCount: typeItemCount })
    .from(types)
    .where(eq(types.id, id));
  if (!row) throw new TypeNotFound();
  const issueRows = await db
    .select({ issue: issues, itemCount: issueItemCount })
    .from(issues)
    .where(eq(issues.typeId, id))
    .orderBy(
      sql`coalesce(${issues.year}, ${issues.yearFrom})`,
      sql`${issues.year} ASC NULLS LAST`,
      sql`${issues.mintMark} ASC NULLS FIRST`,
      asc(issues.createdAt),
    );
  return {
    type: toType(row.type, row.issueCount, row.itemCount),
    issues: issueRows.map((issueRow) => toIssue(issueRow.issue, issueRow.itemCount)),
  };
}

export async function getIssue(id: string): Promise<{ issue: Issue; type: CatalogueType }> {
  if (!isUuid(id)) throw new IssueNotFound();
  const [row] = await getDb()
    .select({ issue: issues, type: types, issueCount, typeItemCount, issueItemCount })
    .from(issues)
    .innerJoin(types, eq(types.id, issues.typeId))
    .where(eq(issues.id, id));
  if (!row) throw new IssueNotFound();
  return {
    issue: toIssue(row.issue, row.issueItemCount),
    type: toType(row.type, row.issueCount, row.typeItemCount),
  };
}

// Types

export async function createType(input: TypeInput): Promise<CatalogueType> {
  checkTypeYears(input.yearFrom ?? null, input.yearTo ?? null);
  const [created] = await getDb()
    .insert(types)
    .values({ ...input, origin: "hand_entered" })
    .returning();
  return toType(created, 0, 0);
}

export async function editType(id: string, edit: TypeEdit): Promise<CatalogueType> {
  if (!isUuid(id)) throw new TypeNotFound();
  return getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(types).where(eq(types.id, id)).for("update");
    if (!current) throw new TypeNotFound();
    if (current.origin === "numista") {
      throw new ImportedReadOnly("This Type was imported from Numista, so its details can't be edited");
    }
    checkTypeYears(
      edit.yearFrom === undefined ? current.yearFrom : edit.yearFrom,
      edit.yearTo === undefined ? current.yearTo : edit.yearTo,
    );
    const [updated] = await tx
      .update(types)
      .set({ ...edit, updatedAt: new Date() })
      .where(eq(types.id, id))
      .returning();
    const [{ issues: issueTotal }] = await tx.select({ issues: count() }).from(issues).where(eq(issues.typeId, id));
    return toType(updated, issueTotal, await countItems(tx, eq(issues.typeId, id)));
  });
}

/** Deletes a Type and all its Issues, unless any of them has Items. */
export async function deleteType(id: string): Promise<void> {
  if (!isUuid(id)) throw new TypeNotFound();
  await refuseIfItemsAppear("Type", () =>
    getDb().transaction(async (tx) => {
      const [type] = await tx.select({ id: types.id }).from(types).where(eq(types.id, id)).for("update");
      if (!type) throw new TypeNotFound();
      const itemTotal = await countItems(tx, eq(issues.typeId, id));
      if (itemTotal > 0) throw new HasItems("Type", itemTotal);
      await tx.delete(types).where(eq(types.id, id));
    }),
  );
}

// Issues

export async function addIssue(typeId: string, input: IssueInput): Promise<Issue> {
  if (!isUuid(typeId)) throw new TypeNotFound();
  const dating = checkIssueDating(input.year ?? null, input.yearFrom ?? null, input.yearTo ?? null);
  return getDb().transaction(async (tx) => {
    const [type] = await tx.select({ id: types.id }).from(types).where(eq(types.id, typeId)).for("share");
    if (!type) throw new TypeNotFound();
    const [created] = await tx
      .insert(issues)
      .values({
        typeId,
        origin: "hand_entered",
        ...dating,
        mintMark: input.mintMark ?? null,
        mintage: input.mintage ?? null,
        comment: input.comment ?? null,
      })
      .returning();
    return toIssue(created, 0);
  });
}

export async function editIssue(id: string, edit: IssueInput): Promise<Issue> {
  if (!isUuid(id)) throw new IssueNotFound();
  return getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(issues).where(eq(issues.id, id)).for("update");
    if (!current) throw new IssueNotFound();
    if (current.origin === "numista") {
      throw new ImportedReadOnly("This Issue was imported from Numista, so it can't be edited");
    }
    const redated = edit.year !== undefined || edit.yearFrom !== undefined || edit.yearTo !== undefined;
    const dating = redated
      ? checkIssueDating(edit.year ?? null, edit.yearFrom ?? null, edit.yearTo ?? null)
      : { year: current.year, yearFrom: current.yearFrom, yearTo: current.yearTo };
    const [updated] = await tx
      .update(issues)
      .set({
        ...dating,
        mintMark: edit.mintMark,
        mintage: edit.mintage,
        comment: edit.comment,
        updatedAt: new Date(),
      })
      .where(eq(issues.id, id))
      .returning();
    return toIssue(updated, await countItems(tx, eq(issues.id, id)));
  });
}

/** Deletes an Issue, unless it has Items. */
export async function deleteIssue(id: string): Promise<void> {
  if (!isUuid(id)) throw new IssueNotFound();
  await refuseIfItemsAppear("Issue", () =>
    getDb().transaction(async (tx) => {
      const [issue] = await tx
        .select({ origin: issues.origin, removedFromNumistaAt: issues.removedFromNumistaAt })
        .from(issues)
        .where(eq(issues.id, id))
        .for("update");
      if (!issue) throw new IssueNotFound();
      // An Issue Numista has dropped is the collector's to delete, once its Items are moved.
      if (issue.origin === "numista" && issue.removedFromNumistaAt === null) {
        throw new ImportedReadOnly("This Issue was imported from Numista, so it can't be deleted on its own");
      }
      const itemTotal = await countItems(tx, eq(issues.id, id));
      if (itemTotal > 0) throw new HasItems("Issue", itemTotal);
      await tx.delete(issues).where(eq(issues.id, id));
    }),
  );
}

// Resolving an Issue Linking couldn't match

/**
 * Keeps a hand-added Issue as it is, under its now-Numista Type: it stops being listed as
 * unmatched. Keeping one that isn't listed changes nothing.
 */
export async function keepIssue(id: string): Promise<Issue> {
  if (!isUuid(id)) throw new IssueNotFound();
  return getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(issues).where(eq(issues.id, id)).for("update");
    if (!current) throw new IssueNotFound();
    if (current.origin === "numista") {
      throw new ImportedReadOnly("This Issue came from Numista, so there's nothing to resolve");
    }
    const [updated] =
      current.unmatchedOnLinkAt === null
        ? [current]
        : await tx
            .update(issues)
            .set({ unmatchedOnLinkAt: null, updatedAt: new Date() })
            .where(eq(issues.id, id))
            .returning();
    return toIssue(updated, await countOwnedItems(tx, id));
  });
}

/**
 * Merges a hand-added Issue into one of its Type's Numista Issues: every Item it has (Owned or
 * not) moves to that Issue, and the hand-added Issue is deleted.
 */
export async function mergeIssue(id: string, intoId: string): Promise<{ issue: Issue; movedItems: number }> {
  if (!isUuid(id)) throw new IssueNotFound();
  if (!isUuid(intoId)) throw new InvalidCatalogueEntry("There's no Issue to merge into with that id");
  if (id === intoId) throw new InvalidCatalogueEntry("An Issue can't be merged into itself");
  return getDb().transaction(async (tx) => {
    // Both locked, in a fixed order so two merges can't deadlock, and so neither changes meanwhile.
    const locked = await tx
      .select()
      .from(issues)
      .where(inArray(issues.id, [id, intoId]))
      .orderBy(asc(issues.id))
      .for("update");
    const source = locked.find((row) => row.id === id);
    const target = locked.find((row) => row.id === intoId);
    if (!source) throw new IssueNotFound();
    if (source.origin === "numista") {
      throw new ImportedReadOnly("This Issue came from Numista, so it can't be merged into another");
    }
    if (!target || target.typeId !== source.typeId) {
      throw new InvalidCatalogueEntry("An Issue can only be merged into another Issue of the same Type");
    }
    if (target.origin !== "numista") {
      throw new InvalidCatalogueEntry("An Issue can only be merged into one of Numista's Issues");
    }
    const moved = await tx
      .update(items)
      .set({ issueId: intoId, updatedAt: new Date() })
      .where(eq(items.issueId, id))
      .returning({ id: items.id });
    await tx.delete(issues).where(eq(issues.id, id));
    return { issue: toIssue(target, await countOwnedItems(tx, intoId)), movedItems: moved.length };
  });
}

// Items

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Counts the Items on the Issues that match `where`. */
async function countItems(tx: Transaction, where: SQL): Promise<number> {
  const [{ total }] = await tx
    .select({ total: count() })
    .from(items)
    .innerJoin(issues, eq(issues.id, items.issueId))
    .where(where);
  return total;
}

async function countOwnedItems(tx: Transaction, issueId: string): Promise<number> {
  const [{ total }] = await tx
    .select({ total: count() })
    .from(items)
    .where(and(eq(items.issueId, issueId), eq(items.status, "owned")));
  return total;
}

/**
 * Runs a delete, and if an Item was added to the Issue in the meantime (the database's foreign
 * key refuses the delete), reports it the same way as the check before it.
 */
async function refuseIfItemsAppear(what: "Type" | "Issue", run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    const cause = error instanceof Error && "cause" in error ? error.cause : error;
    if (typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23503") {
      throw new HasItems(what, 1);
    }
    throw error;
  }
}

// Rules

function checkTypeYears(yearFrom: number | null, yearTo: number | null) {
  if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) {
    throw new InvalidCatalogueEntry("A Type's year range can't end before it starts");
  }
}

/** A dated Issue has a year. An undated Issue has a year range instead. */
function checkIssueDating(year: number | null, yearFrom: number | null, yearTo: number | null) {
  if (year !== null) {
    if (yearFrom !== null || yearTo !== null) {
      throw new InvalidCatalogueEntry("A dated Issue has a year, not a year range");
    }
    return { year, yearFrom: null, yearTo: null };
  }
  if (yearFrom === null || yearTo === null) {
    throw new InvalidCatalogueEntry("An Issue needs a year, or a year range (from and to) if it's undated");
  }
  if (yearFrom > yearTo) throw new InvalidCatalogueEntry("An undated Issue's year range can't end before it starts");
  return { year: null, yearFrom, yearTo };
}

// Shapes

function toType(row: typeof types.$inferSelect, issueCount: number, itemCount: number): CatalogueType {
  return {
    id: row.id,
    origin: row.origin,
    numistaId: row.numistaId,
    issuer: row.issuer,
    title: row.title,
    denomination: row.denomination,
    yearFrom: row.yearFrom,
    yearTo: row.yearTo,
    composition: row.composition,
    weightGrams: row.weightGrams,
    diameterMm: row.diameterMm,
    thicknessMm: row.thicknessMm,
    shape: row.shape,
    notes: row.notes,
    images: {
      obverse: toImage(
        row.obverseImageUrl,
        row.obverseThumbnailUrl,
        row.obverseCopyright,
        row.obverseCopyrightUrl,
        row.obverseLicenceName,
        row.obverseLicenceUrl,
      ),
      reverse: toImage(
        row.reverseImageUrl,
        row.reverseThumbnailUrl,
        row.reverseCopyright,
        row.reverseCopyrightUrl,
        row.reverseLicenceName,
        row.reverseLicenceUrl,
      ),
    },
    lastRefreshedAt: row.lastRefreshedAt,
    issueCount,
    itemCount,
  };
}

function toImage(
  url: string | null,
  thumbnailUrl: string | null,
  copyright: string | null,
  copyrightUrl: string | null,
  licenceName: string | null,
  licenceUrl: string | null,
): TypeImage | null {
  return url === null ? null : { url, thumbnailUrl, copyright, copyrightUrl, licenceName, licenceUrl };
}

function toIssue(row: typeof issues.$inferSelect, itemCount: number): Issue {
  return {
    id: row.id,
    typeId: row.typeId,
    origin: row.origin,
    numistaIssueId: row.numistaIssueId,
    dated: row.year !== null,
    year: row.year,
    yearFrom: row.yearFrom,
    yearTo: row.yearTo,
    mintMark: row.mintMark,
    mintage: row.mintage,
    comment: row.comment,
    removedFromNumistaAt: row.removedFromNumistaAt,
    unmatchedOnLinkAt: row.unmatchedOnLinkAt,
    itemCount,
  };
}

function isUuid(value: string) {
  return z.uuid().safeParse(value).success;
}
