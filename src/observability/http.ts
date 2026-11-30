// Measures and logs every HTTP request the app's server handles: pages, API routes, server
// functions and static assets alike, including those the Access check turns away.
//
// It listens on Node's built-in HTTP diagnostics channels rather than wrapping handlers, because
// Next.js's standalone server owns the HTTP server and gives no hook that sees the final status.
// Each request gets a request id: the caller's `x-request-id` when it's a plausible one, otherwise
// a new UUID. It's put on the request (so Next.js and our code can read it), echoed in the
// response's `x-request-id` header, and attached to every log line written while serving it.
import { randomUUID } from "node:crypto";
import diagnostics from "node:diagnostics_channel";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { enterRequest, log } from "./log";
import { metrics } from "./metrics";

export const REQUEST_ID_HEADER = "x-request-id";
const VALID_REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;
const PLAIN_SEGMENT = /^[A-Za-z0-9._~-]{1,64}$/;
const MAX_SEGMENTS = 6;

type Message = { request: IncomingMessage; response: ServerResponse; server: Server };
type InFlight = { started: bigint; requestId: string; method: string; path: string };

type State = { installed: boolean; ignored: WeakSet<Server>; inFlight: WeakMap<ServerResponse, InFlight> };
// On globalThis, so the subscription happens once per process however Next.js bundles this module.
const stateKey = Symbol.for("coincollector.httpInstrumentation");
const global = globalThis as { [stateKey]?: State };
const state = (global[stateKey] ??= { installed: false, ignored: new WeakSet(), inFlight: new WeakMap() });

/** Starts measuring and logging requests on every HTTP server in this process, except ignored ones. */
export function instrumentHttp() {
  if (state.installed) return;
  state.installed = true;
  diagnostics.subscribe("http.server.request.start", (message) => guard(() => onStart(message as Message)));
  diagnostics.subscribe("http.server.response.finish", (message) => guard(() => onFinish(message as Message)));
}

/** Leaves a server's requests out, e.g. the internal port's probes and scrapes. */
export function ignoreServer(server: Server) {
  state.ignored.add(server);
}

// A subscriber that throws would crash the process, so a fault here only costs a measurement.
function guard(run: () => void) {
  try {
    run();
  } catch (error) {
    log.error("Couldn't instrument an HTTP request", { error });
  }
}

function onStart({ request, response, server }: Message) {
  if (state.ignored.has(server)) return;
  const incoming = request.headers[REQUEST_ID_HEADER];
  const requestId = typeof incoming === "string" && VALID_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  request.headers[REQUEST_ID_HEADER] = requestId;
  response.setHeader(REQUEST_ID_HEADER, requestId);
  // Everything that runs for this request from here on (the proxy, routes) logs with its id.
  enterRequest(requestId);
  state.inFlight.set(response, {
    started: process.hrtime.bigint(),
    requestId,
    method: METHODS.has(request.method ?? "") ? request.method! : "OTHER",
    path: (request.url ?? "/").split("?")[0],
  });
}

function onFinish({ response }: Message) {
  const request = state.inFlight.get(response);
  if (!request) return;
  state.inFlight.delete(response);
  const seconds = Number(process.hrtime.bigint() - request.started) / 1e9;
  const status = response.statusCode;
  const route = routeOf(request.path, status);
  metrics().httpRequestDuration.observe({ method: request.method, route, status: String(status) }, seconds);
  log.info("request", {
    requestId: request.requestId,
    method: request.method,
    path: request.path,
    route,
    status,
    durationMs: Math.round(seconds * 1000 * 10) / 10,
  });
}

/**
 * The `route` label for a request: its path with ids replaced by `:id`, so one route is one
 * series. Requests the Access check turned away are all `(refused)`, since anyone inside the
 * cluster can send them with any path, and every series costs Prometheus memory.
 */
export function routeOf(path: string, status: number): string {
  if (status === 401 || status === 403) return "(refused)";
  if (path.startsWith("/_next/static/")) return "/_next/static";
  const segments = path.split("/").filter(Boolean);
  if (segments.length > MAX_SEGMENTS) return "(other)";
  return (
    "/" +
    segments
      .map((segment) => {
        if (ID_SEGMENT.test(segment)) return ":id";
        return PLAIN_SEGMENT.test(segment) ? segment : ":param";
      })
      .join("/")
  );
}
