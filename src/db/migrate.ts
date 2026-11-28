// Applies schema migrations. This is the one migration command, used in development
// (`pnpm db:migrate`) and by the Kubernetes migration Job. It imports packages only,
// so Node can run it directly with type stripping, without the Next.js build.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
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

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error(JSON.stringify({ level: "error", msg: "DATABASE_URL is not set" }));
    process.exit(1);
  }
  try {
    await runMigrations(url);
    console.log(JSON.stringify({ level: "info", msg: "migrations applied" }));
  } catch (error) {
    console.error(JSON.stringify({ level: "error", msg: "migrations failed", error: String(error) }));
    process.exit(1);
  }
}
