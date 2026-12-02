// Request ids, HTTP metrics and structured logs, on a real HTTP server in this process, as the
// Next.js server gets them in production.
import { once } from "node:events";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ignoreServer, instrumentHttp, routeOf } from "@/observability/http";
import { log, REDACTED, redact } from "@/observability/log";
import { internal, sample } from "./support/api";

const servers: Server[] = [];

async function serve(handler: RequestListener, { ignored = false } = {}) {
  instrumentHttp();
  const server = createServer(handler);
  if (ignored) ignoreServer(server);
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  vi.restoreAllMocks();
});

/** Captures the JSON log lines written while `run` runs. */
async function logLines(run: () => Promise<void>) {
  const lines: Array<Record<string, unknown>> = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => lines.push(JSON.parse(line)));
  await run();
  // The request's own log line is written once the response has finished.
  await new Promise((resolve) => setTimeout(resolve, 20));
  return lines;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("request ids", () => {
  it("gives each request an id, in the response and on every log line written for it", async () => {
    const url = await serve(async (_req, res) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.info("handling it");
      res.end("ok");
    });

    let header: string | null = null;
    const lines = await logLines(async () => {
      header = (await fetch(`${url}/api/types`)).headers.get("x-request-id");
    });

    expect(header).toMatch(UUID);
    const handling = lines.find((line) => line.msg === "handling it");
    expect(handling).toMatchObject({ level: "info", requestId: header });
    expect(handling?.time).toEqual(expect.any(String));
    expect(lines.find((line) => line.msg === "request")).toMatchObject({
      requestId: header,
      method: "GET",
      path: "/api/types",
      route: "/api/types",
      status: 200,
    });
  });

  it("keeps a caller's request id, and lets the app read it from the request", async () => {
    let seen: string | undefined;
    const url = await serve((req, res) => {
      seen = req.headers["x-request-id"] as string;
      res.end();
    });

    const kept = await fetch(url, { headers: { "x-request-id": "edge-1234.abc" } });
    expect(kept.headers.get("x-request-id")).toBe("edge-1234.abc");
    expect(seen).toBe("edge-1234.abc");

    const replaced = await fetch(url, { headers: { "x-request-id": "not ok; <script>" } });
    expect(replaced.headers.get("x-request-id")).toMatch(UUID);
    expect(seen).toMatch(UUID);
  });

  it("gives concurrent requests their own ids", async () => {
    const url = await serve(async (req, res) => {
      await new Promise((resolve) => setTimeout(resolve, Number(new URL(req.url!, "http://x").searchParams.get("wait"))));
      log.info("done", { echo: req.headers["x-request-id"] });
      res.end();
    });

    const lines = await logLines(async () => {
      await Promise.all([30, 1, 15].map((wait) => fetch(`${url}/?wait=${wait}`)));
    });

    const done = lines.filter((line) => line.msg === "done");
    expect(done).toHaveLength(3);
    for (const line of done) expect(line.requestId).toBe(line.echo);
  });
});

describe("HTTP metrics", () => {
  const count = (body: string, labels: Record<string, string>) =>
    sample(body, "coincollector_http_request_duration_seconds_count", labels);

  it("counts requests by method, route and status, with ids folded into the route", async () => {
    const url = await serve((req, res) => {
      res.statusCode = req.url!.includes("missing") ? 404 : req.method === "POST" ? 201 : 200;
      res.end();
    });
    const before = (await internal.text("/metrics")).body;

    await fetch(`${url}/api/items/0b7c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3`);
    await fetch(`${url}/api/items/11111111-2222-4333-8444-555555555555?view=full`);
    await fetch(`${url}/api/numista/types/900001/import`, { method: "POST" });
    await fetch(`${url}/api/types/missing`);

    const after = (await internal.text("/metrics")).body;
    const delta = (labels: Record<string, string>) => count(after, labels) - count(before, labels);
    expect(delta({ method: "GET", route: "/api/items/:id", status: "200" })).toBe(2);
    expect(delta({ method: "POST", route: "/api/numista/types/:id/import", status: "201" })).toBe(1);
    expect(delta({ method: "GET", route: "/api/types/missing", status: "404" })).toBe(1);
  });

  it("leaves out servers it's told to ignore, like the internal port's", async () => {
    const url = await serve((_req, res) => res.end(), { ignored: true });
    const before = (await internal.text("/metrics")).body;

    const lines = await logLines(async () => {
      const response = await fetch(`${url}/ignored-path`);
      expect(response.headers.get("x-request-id")).toBeNull();
    });

    const after = (await internal.text("/metrics")).body;
    expect(count(after, { route: "/ignored-path" })).toBe(count(before, { route: "/ignored-path" }));
    expect(lines).toEqual([]);
  });
});

describe("the route label", () => {
  it.each([
    ["/", 200, "/"],
    ["/catalogue/types/0b7c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3", 200, "/catalogue/types/:id"],
    ["/api/numista/types/900001/import", 201, "/api/numista/types/:id/import"],
    ["/_next/static/chunks/app/page-0123abcd.js", 200, "/_next/static"],
    ["/api/types/%3Cscript%3E", 404, "/api/types/:param"],
    ["/a/b/c/d/e/f/g", 404, "(other)"],
    ["/any/path/at/all", 403, "(refused)"],
    ["/api/types", 401, "(refused)"],
  ])("labels %s (%i) as %s", (path, status, route) => {
    expect(routeOf(path, status)).toBe(route);
  });
});

describe("log lines", () => {
  it("are one JSON object per line on stdout", async () => {
    const lines = await logLines(async () => log.warn("Something odd", { count: 2 }));
    expect(lines).toEqual([{ time: expect.any(String), level: "warn", msg: "Something odd", count: 2 }]);
  });

  it("never contain secrets, however they're nested", () => {
    expect(
      redact({
        headers: { authorization: "Bearer abc", "cf-access-jwt-assertion": "eyJ.x.y", Cookie: "CF_Authorization=eyJ" },
        apiKey: "k",
        "numista-api-key": "k",
        config: { DATABASE_PASSWORD: "p", clientSecret: "s", accessToken: "t" },
        email: "collector@example.com",
      }),
    ).toEqual({
      headers: { authorization: REDACTED, "cf-access-jwt-assertion": REDACTED, Cookie: REDACTED },
      apiKey: REDACTED,
      "numista-api-key": REDACTED,
      config: { DATABASE_PASSWORD: REDACTED, clientSecret: REDACTED, accessToken: REDACTED },
      email: "collector@example.com",
    });
  });

  it("mask the password in a connection string, even inside an error", async () => {
    const error = new Error("connect failed: postgresql://coincollector:hunter2@db:5432/coincollector");
    const lines = await logLines(async () => log.error("Database down", { error, url: "postgres://app:pw@db/x" }));

    const text = JSON.stringify(lines);
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain(":pw@");
    expect(lines[0]).toMatchObject({
      level: "error",
      error: { name: "Error", message: `connect failed: postgresql://coincollector:${REDACTED}@db:5432/coincollector` },
      url: `postgres://app:${REDACTED}@db/x`,
    });
  });
});
