import { NextResponse, type NextRequest } from "next/server";
import { verifyAccess } from "@/access/access";
import { problem } from "@/lib/http";

// Runs before every request on the app's port: pages, API routes, server functions and static
// assets alike. There is deliberately no matcher and no path that skips the check. Health and
// metrics are served on a separate internal port instead (see src/internal/), which the
// Cloudflare Tunnel never routes to.
export async function proxy(request: NextRequest) {
  const access = await verifyAccess(request);
  if (!access.ok) return problem(access.status, access.reason);
  return NextResponse.next();
}
