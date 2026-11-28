import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = ReturnType<typeof createDatabase>;

export function createDatabase(url: string) {
  const client = postgres(url, { connect_timeout: 5, onnotice: () => {} });
  return drizzle(client, { schema });
}

let current: Database | undefined;

/** The app's database, connected lazily from DATABASE_URL. */
export function getDb(): Database {
  if (!current) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    current = createDatabase(url);
  }
  return current;
}

/** Points the app at another database. Used by the test harness to isolate each test. */
export function setDb(db: Database | undefined) {
  current = db;
}
