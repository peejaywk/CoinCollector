import { listIssuers } from "@/catalogue/catalogue";
import { json } from "@/lib/http";

/** The issuers in the catalogue, each with how many Types it has: the first step of browsing. */
export async function GET() {
  return json({ issuers: await listIssuers() });
}
