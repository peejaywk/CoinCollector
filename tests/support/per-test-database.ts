import { randomUUID } from "node:crypto";
import { afterEach, beforeEach } from "vitest";
import { createDatabase, setDb, type Database } from "@/db/client";
import { databaseUrl, TEMPLATE_DATABASE, withAdmin } from "./databases";

// Every test runs against its own copy of the migrated template, so tests never see
// each other's data and can run in parallel.
let name: string;
let db: Database;

beforeEach(async () => {
  name = `test_${randomUUID().replaceAll("-", "")}`;
  await withAdmin((sql) => sql.unsafe(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE_DATABASE}`));
  db = createDatabase(databaseUrl(name));
  setDb(db);
});

afterEach(async () => {
  setDb(undefined);
  await db.$client.end();
  await withAdmin((sql) => sql.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`));
});
