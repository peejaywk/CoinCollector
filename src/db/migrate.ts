// Applies schema migrations. This is the one migration command, used in development
// (`pnpm db:migrate`) and by the Kubernetes migration Job. It imports packages only,
// so Node can run it directly with type stripping, without the Next.js build.
//
// `node src/db/migrate.ts --wait` applies nothing: it waits until every migration has been
// applied (by the Job), so the app's pods don't start serving against an old schema.
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

export async function runMigrations(url: string) {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}

/** How many of the migrations in `drizzle/` the database hasn't applied yet. */
export async function pendingMigrations(url: string): Promise<number> {
  const expected = readMigrationFiles({ migrationsFolder });
  const client = postgres(url, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    const [{ tracked }] = await client<{ tracked: boolean }[]>`
      select to_regclass('drizzle.__drizzle_migrations') is not null as tracked`;
    if (!tracked) return expected.length;
    const applied = await client<{ hash: string }[]>`select hash from drizzle.__drizzle_migrations`;
    const hashes = new Set(applied.map((row) => row.hash));
    return expected.filter((migration) => !hashes.has(migration.hash)).length;
  } finally {
    await client.end();
  }
}

function log(level: "info" | "error", msg: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, msg, ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
}

async function waitForMigrations(url: string, timeoutSeconds: number) {
  const deadline = Date.now() + timeoutSeconds * 1000;
  for (;;) {
    let pending: number | undefined;
    try {
      pending = await pendingMigrations(url);
      if (pending === 0) return log("info", "migrations are applied");
    } catch (error) {
      log("info", "database not reachable yet", { error: String(error) });
    }
    if (Date.now() > deadline) throw new Error(`gave up after ${timeoutSeconds}s (${pending ?? "unknown"} pending)`);
    if (pending !== undefined) log("info", "waiting for migrations", { pending });
    await sleep(2000);
  }
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    log("error", "DATABASE_URL is not set");
    process.exit(1);
  }
  const wait = process.argv.includes("--wait");
  try {
    if (wait) {
      await waitForMigrations(url, Number(process.env.MIGRATION_WAIT_SECONDS ?? 300));
    } else {
      await runMigrations(url);
      log("info", "migrations applied");
    }
  } catch (error) {
    log("error", wait ? "migrations not applied" : "migrations failed", { error: String(error) });
    process.exit(1);
  }
}
