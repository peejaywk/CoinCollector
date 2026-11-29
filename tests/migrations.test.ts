import { afterEach, describe, expect, it } from "vitest";
import { pendingMigrations, runMigrations } from "../src/db/migrate";
import { databaseUrl, withAdmin } from "./support/databases";

const EMPTY_DATABASE = "coincollector_test_unmigrated";

describe("pending migrations", () => {
  afterEach(async () => {
    await withAdmin((sql) => sql.unsafe(`DROP DATABASE IF EXISTS ${EMPTY_DATABASE} WITH (FORCE)`));
  });

  it("counts every migration on a database that has never been migrated", async () => {
    await withAdmin((sql) => sql.unsafe(`CREATE DATABASE ${EMPTY_DATABASE}`));

    expect(await pendingMigrations(databaseUrl(EMPTY_DATABASE))).toBeGreaterThan(0);
  });

  it("reports none once the migrations are applied", async () => {
    await withAdmin((sql) => sql.unsafe(`CREATE DATABASE ${EMPTY_DATABASE}`));
    await runMigrations(databaseUrl(EMPTY_DATABASE));

    expect(await pendingMigrations(databaseUrl(EMPTY_DATABASE))).toBe(0);
  });
});
