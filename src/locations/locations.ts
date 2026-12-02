import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { listItems, owned, type Item } from "@/collection/items";
import { getDb } from "@/db/client";
import { items, locations } from "@/db/schema";

export type Location = { id: string; name: string };
/** A Location in a list, with how many Owned Items it holds. */
export type LocationSummary = Location & { itemCount: number };

export const locationNameSchema = z
  .string()
  .trim()
  .min(1, "A Location needs a name")
  .max(100, "A Location name can be at most 100 characters");

export class LocationNameTaken extends Error {
  constructor(name: string) {
    super(`There is already a Location called "${name}"`);
  }
}

export class LocationNotFound extends Error {
  constructor() {
    super("Location not found");
  }
}

/** A Location that still holds Items, which would lose their place if it were deleted. */
export class LocationHoldsItems extends Error {
  constructor(itemTotal: number) {
    const items = itemTotal === 1 ? "1 Item" : `${itemTotal} Items`;
    super(`This Location holds ${items}. Move ${itemTotal === 1 ? "it" : "them"} to another Location first`);
  }
}

const columns = { id: locations.id, name: locations.name };
// Only Owned Items count: a Sold, Swapped or Lost Item is no longer in the Location.
const itemCount = sql<number>`(SELECT count(*) FROM items
  WHERE items.location_id = locations.id AND items.status = 'owned')::int`;

export async function listLocations(): Promise<LocationSummary[]> {
  return getDb()
    .select({ ...columns, itemCount })
    .from(locations)
    .orderBy(asc(sql`lower(${locations.name})`));
}

/** A Location with the Owned Items it holds. */
export async function getLocation(id: string): Promise<{ location: LocationSummary; items: Item[] }> {
  if (!isUuid(id)) throw new LocationNotFound();
  const [location] = await getDb()
    .select({ ...columns, itemCount })
    .from(locations)
    .where(eq(locations.id, id));
  if (!location) throw new LocationNotFound();
  return { location, items: await listItems({ locationId: id }) };
}

/**
 * Deletes a Location, unless it holds Owned Items: they have to be moved first. Items that have
 * left the collection but still remember the Location lose it.
 */
export async function deleteLocation(id: string): Promise<void> {
  if (!isUuid(id)) throw new LocationNotFound();
  try {
    await getDb().transaction(async (tx) => {
      const [location] = await tx
        .select({ id: locations.id })
        .from(locations)
        .where(eq(locations.id, id))
        .for("update");
      if (!location) throw new LocationNotFound();
      const [{ total }] = await tx
        .select({ total: count() })
        .from(items)
        .where(and(eq(items.locationId, id), owned));
      if (total > 0) throw new LocationHoldsItems(total);
      await tx
        .update(items)
        .set({ locationId: null, position: null, updatedAt: new Date() })
        .where(and(eq(items.locationId, id), ne(items.status, "owned")));
      await tx.delete(locations).where(eq(locations.id, id));
    });
  } catch (error) {
    // An Item was put here in the meantime, and the database's foreign key refused the delete.
    const cause = error instanceof Error && "cause" in error ? error.cause : error;
    if (typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23503") {
      throw new LocationHoldsItems(1);
    }
    throw error;
  }
}

export async function createLocation(name: string): Promise<Location> {
  try {
    const [created] = await getDb().insert(locations).values({ name }).returning(columns);
    return created;
  } catch (error) {
    throw translateUniqueViolation(error, name);
  }
}

export async function renameLocation(id: string, name: string): Promise<Location> {
  if (!isUuid(id)) throw new LocationNotFound();
  try {
    const [renamed] = await getDb()
      .update(locations)
      .set({ name, updatedAt: new Date() })
      .where(eq(locations.id, id))
      .returning(columns);
    if (!renamed) throw new LocationNotFound();
    return renamed;
  } catch (error) {
    throw translateUniqueViolation(error, name);
  }
}

function translateUniqueViolation(error: unknown, name: string): unknown {
  const cause = error instanceof Error && "cause" in error ? error.cause : error;
  if (typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505") {
    return new LocationNameTaken(name);
  }
  return error;
}

function isUuid(value: string) {
  return z.uuid().safeParse(value).success;
}
