import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { locations } from "@/db/schema";

export type Location = { id: string; name: string };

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

const columns = { id: locations.id, name: locations.name };

export async function listLocations(): Promise<Location[]> {
  return getDb().select(columns).from(locations).orderBy(asc(sql`lower(${locations.name})`));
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
