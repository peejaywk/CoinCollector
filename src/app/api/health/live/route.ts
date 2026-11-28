import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Liveness: the process is up and serving requests. Deliberately ignores the database. */
export function GET() {
  return json({ status: "ok" });
}
