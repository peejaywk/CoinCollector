import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Readiness: the app can reach its database, so it can serve real traffic. */
export async function GET() {
  try {
    await getDb().execute(sql`select 1`);
    return json({ status: "ok", checks: { database: "ok" } });
  } catch {
    return json({ status: "unavailable", checks: { database: "unreachable" } }, 503);
  }
}
