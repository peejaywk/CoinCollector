// A client for the app's HTTP API. It sends real Request objects to the Next.js route
// handlers and reads back their Responses, so tests exercise the API exactly as the UI
// and other callers see it, without starting a server.
// `never` lets any route's own params type fit; the matched params are passed through as-is.
type Handler = (request: Request, context: { params: Promise<never> }) => Response | Promise<Response>;
// Response bodies are loosely typed so tests can read fields without a cast at every step.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type RouteModule = Partial<Record<"GET" | "POST" | "PATCH" | "PUT" | "DELETE", Handler>>;

const routes: Array<{ pattern: string; load: () => Promise<RouteModule> }> = [
  { pattern: "/api/health/live", load: () => import("@/app/api/health/live/route") },
  { pattern: "/api/health/ready", load: () => import("@/app/api/health/ready/route") },
  { pattern: "/api/locations", load: () => import("@/app/api/locations/route") },
  { pattern: "/api/locations/:id", load: () => import("@/app/api/locations/[id]/route") },
  { pattern: "/api/issuers", load: () => import("@/app/api/issuers/route") },
  { pattern: "/api/types", load: () => import("@/app/api/types/route") },
  { pattern: "/api/types/:id", load: () => import("@/app/api/types/[id]/route") },
  { pattern: "/api/types/:id/issues", load: () => import("@/app/api/types/[id]/issues/route") },
  { pattern: "/api/issues/:id", load: () => import("@/app/api/issues/[id]/route") },
];

export type ApiResponse<T = Json> = { status: number; body: T };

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

async function request<T>(method: string, path: string, body?: unknown, rawBody?: string): Promise<ApiResponse<T>> {
  const url = new URL(path, "http://coincollector.test");
  for (const route of routes) {
    const params = match(route.pattern, url.pathname);
    if (!params) continue;
    const handler = (await route.load())[method as keyof RouteModule];
    if (!handler) return { status: 405, body: undefined as T };
    const init: RequestInit = { method };
    if (rawBody !== undefined || body !== undefined) {
      init.headers = { "content-type": "application/json" };
      init.body = rawBody ?? JSON.stringify(body);
    }
    const response = await handler(new Request(url, init), { params: Promise.resolve(params) as Promise<never> });
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
  }
  return { status: 404, body: undefined as T };
}

export const api = {
  get: <T = Json>(path: string) => request<T>("GET", path),
  post: <T = Json>(path: string, body: unknown) => request<T>("POST", path, body),
  patch: <T = Json>(path: string, body: unknown) => request<T>("PATCH", path, body),
  delete: <T = Json>(path: string) => request<T>("DELETE", path),
  /** Sends a body that isn't valid JSON. */
  raw: <T = Json>(method: string, path: string, rawBody: string) => request<T>(method, path, undefined, rawBody),
};
