import type { Instrumentation } from "next";

// Runs once when the Next.js server starts, before it serves any request.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startup } = await import("./startup");
  startup();
}

// Next.js calls this for every error a page, route or server function throws but doesn't
// handle, so it's logged as JSON with the request's id (see src/observability/http.ts).
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { log } = await import("./observability/log");
  const requestId = request.headers["x-request-id"];
  log.error("Unhandled error while serving a request", {
    ...(typeof requestId === "string" ? { requestId } : {}),
    method: request.method,
    path: request.path.split("?")[0],
    routePath: context.routePath,
    routeType: context.routeType,
    error,
  });
};
