// The collection: Items, the physical coins the collector records against an Issue, with their
// Grade, Finish, Slab grade, Acquisition, notes, Location and Position.
// Every Item has an Item status. Only Owned Items are the collection; Sold, Swapped and Lost Items
// are kept as history.
import { and, asc, desc, eq, isNull, lte, gte, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { IssueNotFound } from "@/catalogue/catalogue";
import { getDb } from "@/db/client";
import { issues, items, locations, types } from "@/db/schema";
import { deleteItemPhotos } from "./photos";
import type { Finish, Grade, ItemStatus } from "./grades";
import type { ItemEdit, ItemFilter, ItemInput, StatusChange } from "./validation";

export type SlabGrade = { company: string; grade: string; number: string | null };

export type Acquisition = {
  /** An ISO date, e.g. "2024-05-18". */
  date: string | null;
  source: string | null;
  /** The price paid as a decimal string, e.g. "12.50", in `currency`. */
  price: string | null;
  currency: string | null;
};

/** The Issue an Item belongs to, with enough of its Type to name it. */
export type ItemIssue = {
  id: string;
  dated: boolean;
  year: number | null;
  yearFrom: number | null;
  yearTo: number | null;
  mintMark: string | null;
  type: { id: string; issuer: string; title: string; denomination: string | null };
};

/** What a Sold Item sold for. Either part may be unknown. */
export type Sale = {
  /** A decimal string, e.g. "15.00", in `currency`. */
  price: string | null;
  currency: string | null;
};

export type Item = {
  id: string;
  issue: ItemIssue;
  status: ItemStatus;
  /** When the Item left the collection (an ISO date). Null while it's Owned. */
  statusDate: string | null;
  /** The sale price of a Sold Item, if recorded. */
  sale: Sale | null;
  grade: Grade;
  finish: Finish;
  slabGrade: SlabGrade | null;
  acquisition: Acquisition;
  location: { id: string; name: string } | null;
  position: string | null;
  notes: string | null;
};

export class ItemNotFound extends Error {
  constructor() {
    super("Item not found");
  }
}

/** An Item whose fields don't make sense, e.g. a Position with no Location, or a Location that doesn't exist. */
export class InvalidItem extends Error {}

// Reading

const selection = {
  item: items,
  issue: issues,
  type: { id: types.id, issuer: types.issuer, title: types.title, denomination: types.denomination },
  location: { id: locations.id, name: locations.name },
};

function selectItems() {
  return getDb()
    .select(selection)
    .from(items)
    .innerJoin(issues, eq(issues.id, items.issueId))
    .innerJoin(types, eq(types.id, issues.typeId))
    .leftJoin(locations, eq(locations.id, items.locationId));
}

/**
 * The collection: Owned Items, filtered by any of Type, issuer, year, Grade and Location, ordered
 * as a catalogue is: by issuer, Type and Issue, then best Grade first.
 */
export async function listItems(filter: ItemFilter = {}): Promise<Item[]> {
  const conditions: SQL[] = [owned];
  if (filter.typeId !== undefined) conditions.push(eq(types.id, filter.typeId));
  if (filter.issuer !== undefined) conditions.push(eq(types.issuer, filter.issuer));
  if (filter.grade !== undefined) conditions.push(eq(items.grade, filter.grade));
  if (filter.locationId !== undefined) conditions.push(eq(items.locationId, filter.locationId));
  if (filter.year !== undefined) {
    // A dated Issue matches its year; an undated Issue matches any year in its range.
    conditions.push(
      or(
        eq(issues.year, filter.year),
        and(isNull(issues.year), lte(issues.yearFrom, filter.year), gte(issues.yearTo, filter.year)),
      )!,
    );
  }
  const rows = await selectItems()
    .where(and(...conditions))
    .orderBy(
      asc(sql`lower(${types.issuer})`),
      asc(sql`lower(${types.title})`),
      asc(sql`coalesce(${issues.year}, ${issues.yearFrom})`),
      sql`${issues.mintMark} ASC NULLS FIRST`,
      desc(items.grade),
      asc(items.createdAt),
    );
  return rows.map(toItem);
}

/**
 * The history: Items that have left the collection (Sold, Swapped or Lost), most recently gone
 * first, with their Acquisition and sale details.
 */
export async function listHistory(): Promise<Item[]> {
  const rows = await selectItems()
    .where(ne(items.status, "owned"))
    .orderBy(desc(items.statusDate), desc(items.updatedAt));
  return rows.map(toItem);
}

export async function getItem(id: string): Promise<Item> {
  if (!isUuid(id)) throw new ItemNotFound();
  const [row] = await selectItems().where(eq(items.id, id));
  if (!row) throw new ItemNotFound();
  return toItem(row);
}

// Writing

/** Records a physical coin against an Issue. Several Items of one Issue are separate Items. */
export async function addItem(issueId: string, input: ItemInput): Promise<Item> {
  if (!isUuid(issueId)) throw new IssueNotFound();
  const id = await getDb().transaction(async (tx) => {
    // Hold the Issue (and the Location) so they can't be deleted under the new Item.
    const [issue] = await tx.select({ id: issues.id }).from(issues).where(eq(issues.id, issueId)).for("share");
    if (!issue) throw new IssueNotFound();
    const locationId = input.locationId ?? null;
    if (locationId !== null) await holdLocation(tx, locationId);
    const position = input.position ?? null;
    checkPosition(locationId, position);
    const [created] = await tx
      .insert(items)
      .values({
        issueId,
        grade: input.grade,
        finish: input.finish ?? "business_strike",
        ...slabColumns(input.slabGrade ?? null),
        ...acquisitionColumns(input.acquisition ?? null),
        locationId,
        position,
        notes: input.notes ?? null,
      })
      .returning({ id: items.id });
    return created.id;
  });
  return getItem(id);
}

/** Edits an Item. Sending `issueId` moves it to another Issue; clearing its Location clears its Position. */
export async function editItem(id: string, edit: ItemEdit): Promise<Item> {
  if (!isUuid(id)) throw new ItemNotFound();
  await getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(items).where(eq(items.id, id)).for("update");
    if (!current) throw new ItemNotFound();
    if (edit.issueId !== undefined && edit.issueId !== current.issueId) {
      const [issue] = await tx.select({ id: issues.id }).from(issues).where(eq(issues.id, edit.issueId)).for("share");
      if (!issue) throw new InvalidItem("That Issue doesn't exist");
    }
    const locationId = edit.locationId === undefined ? current.locationId : edit.locationId;
    if (locationId !== null && locationId !== current.locationId) await holdLocation(tx, locationId);
    const position =
      edit.position !== undefined ? edit.position : locationId === null ? null : current.position;
    checkPosition(locationId, position);
    await tx
      .update(items)
      .set({
        issueId: edit.issueId,
        grade: edit.grade,
        finish: edit.finish,
        ...(edit.slabGrade === undefined ? {} : slabColumns(edit.slabGrade)),
        ...(edit.acquisition === undefined ? {} : acquisitionColumns(edit.acquisition)),
        locationId,
        position,
        notes: edit.notes,
        updatedAt: new Date(),
      })
      .where(eq(items.id, id));
  });
  return getItem(id);
}

/** Deletes an Item entered by mistake, with its photos. */
export async function deleteItem(id: string): Promise<void> {
  if (!isUuid(id)) throw new ItemNotFound();
  await getDb().transaction(async (tx) => {
    const [item] = await tx.select({ id: items.id }).from(items).where(eq(items.id, id)).for("update");
    if (!item) throw new ItemNotFound();
    // Photos leave the bucket first. If that fails, the Item stays and can be deleted again.
    await deleteItemPhotos(tx, id);
    await tx.delete(items).where(eq(items.id, id));
  });
}

/**
 * Changes an Item's status: Sold, Swapped or Lost with the date it left the collection (and, if
 * Sold, an optional sale price), or back to Owned to revert a change made by mistake. The Item
 * keeps its Location and Position, so a reverted Item is back where it was.
 */
export async function changeStatus(id: string, change: StatusChange): Promise<Item> {
  if (!isUuid(id)) throw new ItemNotFound();
  const leaving = change.status !== "owned";
  const sale = change.status === "sold" ? (change.sale ?? null) : null;
  const updated = await getDb()
    .update(items)
    .set({
      status: change.status,
      statusDate: leaving ? (change.date ?? null) : null,
      salePrice: sale?.price ?? null,
      saleCurrency: sale?.currency ?? null,
      updatedAt: new Date(),
    })
    .where(eq(items.id, id))
    .returning({ id: items.id });
  if (updated.length === 0) throw new ItemNotFound();
  return getItem(id);
}

// Rules

/** Only Owned Items are the collection. */
export const owned = eq(items.status, "owned");

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

async function holdLocation(tx: Transaction, locationId: string) {
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(eq(locations.id, locationId))
    .for("share");
  if (!location) throw new InvalidItem("That Location doesn't exist");
}

function checkPosition(locationId: string | null, position: string | null) {
  if (position !== null && locationId === null) {
    throw new InvalidItem("A Position needs a Location: choose where the Item is kept first");
  }
}

function slabColumns(slab: { company: string; grade: string; number?: string | null } | null) {
  return {
    slabCompany: slab?.company ?? null,
    slabGrade: slab?.grade ?? null,
    slabNumber: slab?.number ?? null,
  };
}

function acquisitionColumns(acquisition: Partial<Acquisition> | null) {
  return {
    acquiredOn: acquisition?.date ?? null,
    acquisitionSource: acquisition?.source ?? null,
    price: acquisition?.price ?? null,
    currency: acquisition?.currency ?? null,
  };
}

// Shapes

type Row = {
  item: typeof items.$inferSelect;
  issue: typeof issues.$inferSelect;
  type: ItemIssue["type"];
  location: { id: string; name: string } | null;
};

function toItem({ item, issue, type, location }: Row): Item {
  return {
    id: item.id,
    issue: {
      id: issue.id,
      dated: issue.year !== null,
      year: issue.year,
      yearFrom: issue.yearFrom,
      yearTo: issue.yearTo,
      mintMark: issue.mintMark,
      type,
    },
    status: item.status,
    statusDate: item.statusDate,
    sale:
      item.salePrice === null && item.saleCurrency === null
        ? null
        : { price: item.salePrice, currency: item.saleCurrency },
    grade: item.grade,
    finish: item.finish,
    slabGrade:
      item.slabCompany === null || item.slabGrade === null
        ? null
        : { company: item.slabCompany, grade: item.slabGrade, number: item.slabNumber },
    acquisition: {
      date: item.acquiredOn,
      source: item.acquisitionSource,
      price: item.price,
      currency: item.currency,
    },
    location,
    position: item.position,
    notes: item.notes,
  };
}

function isUuid(value: string) {
  return z.uuid().safeParse(value).success;
}
