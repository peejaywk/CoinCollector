// How many requests this app has sent Numista this calendar month (UTC), against the monthly
// quota. Every request that may have reached Numista counts, whatever it answered.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { numistaUsage } from "@/db/schema";

const thisMonth = sql`date_trunc('month', now() at time zone 'utc')::date`;

/** Adds one request to this month's count. */
export async function recordNumistaRequest(): Promise<void> {
  await getDb()
    .insert(numistaUsage)
    .values({ month: thisMonth, requests: 1 })
    .onConflictDoUpdate({ target: numistaUsage.month, set: { requests: sql`numista_usage.requests + 1` } });
}

/** Requests sent so far this month. */
export async function numistaRequestsThisMonth(): Promise<number> {
  const [row] = await getDb()
    .select({ requests: numistaUsage.requests })
    .from(numistaUsage)
    .where(sql`${numistaUsage.month} = ${thisMonth}`);
  return row?.requests ?? 0;
}
