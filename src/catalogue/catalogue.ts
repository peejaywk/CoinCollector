// The catalogue: Types, their Issues and where they came from (their Origin).
// Types and Issues are entered by hand here, or imported from Numista (./numista-import.ts).
// What came from Numista is read-only, but the collector can add their own Issues to any Type.
import { asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { issues, types } from "@/db/schema";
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

/** A Type or Issue whose fields don't make sense together, e.g. a year range that ends before it starts. */
export class InvalidCatalogueEntry extends Error {}

// Reading

// Written out in full: Drizzle leaves column names unqualified inside a subquery like this one.
const issueCount = sql<number>`(SELECT count(*) FROM issues WHERE issues.type_id = types.id)::int`;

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
    .select({ type: types, issueCount })
    .from(types)
    .where(filter.issuer === undefined ? undefined : eq(types.issuer, filter.issuer))
    .orderBy(asc(sql`lower(${types.title})`), sql`${types.yearFrom} ASC NULLS LAST`, asc(types.createdAt));
  return rows.map((row) => toType(row.type, row.issueCount));
}

export async function getType(id: string): Promise<{ type: CatalogueType; issues: Issue[] }> {
  if (!isUuid(id)) throw new TypeNotFound();
  const db = getDb();
  const [row] = await db.select({ type: types, issueCount }).from(types).where(eq(types.id, id));
  if (!row) throw new TypeNotFound();
  const issueRows = await db
    .select()
    .from(issues)
    .where(eq(issues.typeId, id))
    .orderBy(
      sql`coalesce(${issues.year}, ${issues.yearFrom})`,
      sql`${issues.year} ASC NULLS LAST`,
      sql`${issues.mintMark} ASC NULLS FIRST`,
      asc(issues.createdAt),
    );
  return { type: toType(row.type, row.issueCount), issues: issueRows.map(toIssue) };
}

export async function getIssue(id: string): Promise<{ issue: Issue; type: CatalogueType }> {
  if (!isUuid(id)) throw new IssueNotFound();
  const [row] = await getDb()
    .select({ issue: issues, type: types, issueCount })
    .from(issues)
    .innerJoin(types, eq(types.id, issues.typeId))
    .where(eq(issues.id, id));
  if (!row) throw new IssueNotFound();
  return { issue: toIssue(row.issue), type: toType(row.type, row.issueCount) };
}

// Types

export async function createType(input: TypeInput): Promise<CatalogueType> {
  checkTypeYears(input.yearFrom ?? null, input.yearTo ?? null);
  const [created] = await getDb()
    .insert(types)
    .values({ ...input, origin: "hand_entered" })
    .returning();
  return toType(created, 0);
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
    return toType(updated, issueTotal);
  });
}

/** Deletes a Type and all its Issues. */
export async function deleteType(id: string): Promise<void> {
  if (!isUuid(id)) throw new TypeNotFound();
  await getDb().transaction(async (tx) => {
    // Items (#8): refuse here, before deleting, while any of this Type's Issues still has Items.
    const deleted = await tx.delete(types).where(eq(types.id, id)).returning({ id: types.id });
    if (deleted.length === 0) throw new TypeNotFound();
  });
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
    return toIssue(created);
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
    return toIssue(updated);
  });
}

export async function deleteIssue(id: string): Promise<void> {
  if (!isUuid(id)) throw new IssueNotFound();
  await getDb().transaction(async (tx) => {
    const [current] = await tx.select({ origin: issues.origin }).from(issues).where(eq(issues.id, id)).for("update");
    if (!current) throw new IssueNotFound();
    if (current.origin === "numista") {
      throw new ImportedReadOnly("This Issue was imported from Numista, so it can't be deleted on its own");
    }
    // Items (#8): refuse here, before deleting, while this Issue still has Items.
    await tx.delete(issues).where(eq(issues.id, id));
  });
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

function toType(row: typeof types.$inferSelect, issueCount: number): CatalogueType {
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

function toIssue(row: typeof issues.$inferSelect): Issue {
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
  };
}

function isUuid(value: string) {
  return z.uuid().safeParse(value).success;
}
