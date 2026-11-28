import { runMigrations } from "../../src/db/migrate";
import { databaseUrl, TEMPLATE_DATABASE, withAdmin } from "./databases";

/** Builds a migrated template database once per run. Each test then gets a fresh copy of it. */
export default async function setup() {
  await withAdmin(async (sql) => {
    await sql.unsafe(`DROP DATABASE IF EXISTS ${TEMPLATE_DATABASE} WITH (FORCE)`);
    await sql.unsafe(`CREATE DATABASE ${TEMPLATE_DATABASE}`);
  });
  await runMigrations(databaseUrl(TEMPLATE_DATABASE));
}
