// A client for the app's HTTP API. It sends real Request objects through the app's proxy (the
// Cloudflare Access check, src/proxy.ts) and then to the Next.js route handlers, and reads back
// their Responses, so tests exercise the API exactly as the UI and other callers see it, without
// starting a server.
//
// Every request carries a valid Cloudflare Access token for the collector by default. Pass
// `{ token: null }` to send none, or `{ token: await accessToken({ ... }) }` to send another.
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { NextRequest } from "next/server";
import { ACCESS_TOKEN_HEADER, setAccessKeys } from "@/access/access";
import { handleInternal } from "@/internal/handler";
import { proxy } from "@/proxy";

// `never` lets any route's own params type fit; the matched params are passed through as-is.
type Handler = (request: Request, context: { params: Promise<never> }) => Response | Promise<Response>;
// Response bodies are loosely typed so tests can read fields without a cast at every step.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type RouteModule = Partial<Record<"GET" | "POST" | "PATCH" | "PUT" | "DELETE", Handler>>;

const routes: Array<{ pattern: string; load: () => Promise<RouteModule> }> = [
  { pattern: "/api/locations", load: () => import("@/app/api/locations/route") },
  { pattern: "/api/locations/:id", load: () => import("@/app/api/locations/[id]/route") },
  { pattern: "/api/issuers", load: () => import("@/app/api/issuers/route") },
  { pattern: "/api/types", load: () => import("@/app/api/types/route") },
  { pattern: "/api/types/:id", load: () => import("@/app/api/types/[id]/route") },
  { pattern: "/api/types/:id/refresh", load: () => import("@/app/api/types/[id]/refresh/route") },
  { pattern: "/api/types/:id/link", load: () => import("@/app/api/types/[id]/link/route") },
  { pattern: "/api/types/:id/issues", load: () => import("@/app/api/types/[id]/issues/route") },
  { pattern: "/api/issues/:id", load: () => import("@/app/api/issues/[id]/route") },
  { pattern: "/api/issues/:id/resolve", load: () => import("@/app/api/issues/[id]/resolve/route") },
  { pattern: "/api/issues/:id/items", load: () => import("@/app/api/issues/[id]/items/route") },
  { pattern: "/api/items", load: () => import("@/app/api/items/route") },
  { pattern: "/api/items/:id", load: () => import("@/app/api/items/[id]/route") },
  { pattern: "/api/items/:id/photos", load: () => import("@/app/api/items/[id]/photos/route") },
  {
    pattern: "/api/items/:id/photos/:photoId",
    load: () => import("@/app/api/items/[id]/photos/[photoId]/route"),
  },
  { pattern: "/api/items/:id/status", load: () => import("@/app/api/items/[id]/status/route") },
  { pattern: "/api/goals", load: () => import("@/app/api/goals/route") },
  { pattern: "/api/goals/:id", load: () => import("@/app/api/goals/[id]/route") },
  { pattern: "/api/goals/:id/issues", load: () => import("@/app/api/goals/[id]/issues/route") },
  {
    pattern: "/api/goals/:id/issues/:issueId",
    load: () => import("@/app/api/goals/[id]/issues/[issueId]/route"),
  },
  { pattern: "/api/history", load: () => import("@/app/api/history/route") },
  { pattern: "/api/offline-copy", load: () => import("@/app/api/offline-copy/route") },
  { pattern: "/api/numista/types", load: () => import("@/app/api/numista/types/route") },
  {
    pattern: "/api/numista/types/:numistaId/import",
    load: () => import("@/app/api/numista/types/[numistaId]/import/route"),
  },
];

// --- Cloudflare Access ------------------------------------------------------------------------

/** The Access settings tests run with (set in vitest.config.ts). Made-up values, not a real team. */
export const testAccess = {
  teamDomain: "https://coincollector-test.cloudflareaccess.com",
  audience: "test-audience",
  collectorEmail: "collector@example.com",
} as const;

// A signing key generated for this test run, published to the app as its only Access key, in
// place of Cloudflare's. A second key the app has never seen stands in for a forger.
const KEY_ID = "test-access-key";
const signingKey = await generateKeyPair("RS256");
const strangerKey = await generateKeyPair("RS256");
setAccessKeys(createLocalJWKSet({ keys: [{ ...(await exportJWK(signingKey.publicKey)), kid: KEY_ID, alg: "RS256" }] }));

export type TokenOptions = {
  /** The identity's email. `null` leaves it out, as in a service token. */
  email?: string | null;
  audience?: string | string[];
  issuer?: string;
  /** Seconds from now until it expires; negative for an expired token. Default 1 hour. */
  expiresIn?: number;
  /** "stranger" signs with a key that isn't in the app's key set, under the same key id. */
  signedBy?: "cloudflare" | "stranger";
  keyId?: string;
  claims?: JWTPayload;
};

/** Signs a Cloudflare Access token, valid for the collector unless the options say otherwise. */
export async function accessToken(options: TokenOptions = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const expiresIn = options.expiresIn ?? 3600;
  const email = options.email === undefined ? testAccess.collectorEmail : options.email;
  return new SignJWT({ ...(email === null ? {} : { email }), type: "app", country: "GB", ...options.claims })
    .setProtectedHeader({ alg: "RS256", kid: options.keyId ?? KEY_ID })
    .setIssuer(options.issuer ?? testAccess.teamDomain)
    .setAudience(options.audience ?? [testAccess.audience])
    .setSubject("00000000-0000-4000-8000-000000000001")
    .setIssuedAt(Math.min(now, now + expiresIn - 60))
    .setNotBefore(Math.min(now, now + expiresIn - 60))
    .setExpirationTime(now + expiresIn)
    .sign(options.signedBy === "stranger" ? strangerKey.privateKey : signingKey.privateKey);
}

// --- Requests ---------------------------------------------------------------------------------

export type ApiResponse<T = Json> = { status: number; body: T };
export type RequestOptions = {
  /** The Access token to send. Default: a valid one for the collector. `null` sends none. */
  token?: string | null;
  headers?: Record<string, string>;
};

function match(pattern: string, path: string): Record<string, string> | null {
  const want = pattern.split("/");
  const got = path.split("/");
  if (want.length !== got.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(":")) params[want[i].slice(1)] = decodeURIComponent(got[i]);
    else if (want[i] !== got[i]) return null;
  }
  return params;
}

async function read<T>(response: Response): Promise<ApiResponse<T>> {
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
}

async function dispatch(
  method: string,
  path: string,
  body: unknown,
  rawBody: string | FormData | undefined,
  options: RequestOptions = {},
): Promise<Response> {
  const url = new URL(path, "http://coincollector.test");
  const headers = new Headers(options.headers);
  const token = options.token === undefined ? await accessToken() : options.token;
  if (token !== null) headers.set(ACCESS_TOKEN_HEADER, token);
  // A FormData body sets its own multipart content type, with the boundary.
  if (typeof rawBody === "string" || body !== undefined) headers.set("content-type", "application/json");
  const init = { method, headers, body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)) };

  // The proxy runs first, for every path, as it does in Next.js.
  const proxied = await proxy(new NextRequest(url, init));
  if (proxied.headers.get("x-middleware-next") !== "1") return proxied;

  for (const route of routes) {
    const params = match(route.pattern, url.pathname);
    if (!params) continue;
    const handler = (await route.load())[method as keyof RouteModule];
    if (!handler) return new Response(null, { status: 405 });
    return handler(new Request(url, init), { params: Promise.resolve(params) as Promise<never> });
  }
  return new Response(null, { status: 404 });
}

async function request<T>(
  method: string,
  path: string,
  body: unknown,
  rawBody: string | FormData | undefined,
  options: RequestOptions = {},
): Promise<ApiResponse<T>> {
  return read<T>(await dispatch(method, path, body, rawBody, options));
}

/** The app's port: everything the Cloudflare Tunnel routes to. */
export const api = {
  get: <T = Json>(path: string, options?: RequestOptions) => request<T>("GET", path, undefined, undefined, options),
  post: <T = Json>(path: string, body: unknown, options?: RequestOptions) =>
    request<T>("POST", path, body, undefined, options),
  patch: <T = Json>(path: string, body: unknown, options?: RequestOptions) =>
    request<T>("PATCH", path, body, undefined, options),
  put: <T = Json>(path: string, body: unknown, options?: RequestOptions) =>
    request<T>("PUT", path, body, undefined, options),
  delete: <T = Json>(path: string, options?: RequestOptions) =>
    request<T>("DELETE", path, undefined, undefined, options),
  /** Sends a multipart/form-data body, e.g. a file upload. */
  form: <T = Json>(path: string, form: FormData, options?: RequestOptions) =>
    request<T>("POST", path, undefined, form, options),
  /** A GET's whole Response, for when its headers matter. */
  response: (path: string, options?: RequestOptions) => dispatch("GET", path, undefined, undefined, options),
  /** Sends a body that isn't valid JSON. */
  raw: <T = Json>(method: string, path: string, rawBody: string, options?: RequestOptions) =>
    request<T>(method, path, undefined, rawBody, options),
};

/** The internal port: health and metrics, reachable only inside the cluster. */
export const internal = {
  get: async <T = Json>(path: string) =>
    read<T>(await handleInternal(new Request(new URL(path, "http://coincollector.internal")))),
  /** For a response that isn't JSON, such as /metrics. */
  text: async (path: string) => {
    const response = await handleInternal(new Request(new URL(path, "http://coincollector.internal")));
    return { status: response.status, contentType: response.headers.get("content-type"), body: await response.text() };
  },
};

/**
 * The value of one sample in a /metrics scrape, e.g. `sample(body, "x_total", { outcome: "ok" })`,
 * or 0 when there's no such sample. Labels not given are not checked.
 */
export function sample(body: string, name: string, labels: Record<string, string> = {}): number {
  for (const line of body.split("\n")) {
    const match = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{(.*)\})? (\S+)$/.exec(line);
    if (!match || match[1] !== name) continue;
    const got = Object.fromEntries([...(match[2] ?? "").matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    if (Object.entries(labels).every(([key, value]) => got[key] === value)) return Number(match[3]);
  }
  return 0;
}
