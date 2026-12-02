// The Prometheus metrics on the internal port. Counters live for the whole test run, so tests
// compare a scrape after an action with one taken before it.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NumistaUnavailable } from "@/numista/gateway";
import { observeCall, setNumista } from "@/numista/numista";
import { recordNumistaRequest } from "@/numista/usage";
import { api, internal, sample } from "./support/api";
import { FakeNumista } from "./support/fake-numista";

async function scrape() {
  const response = await internal.text("/metrics");
  expect(response.status).toBe(200);
  return response.body;
}

afterEach(() => setNumista(undefined));

describe("the metrics endpoint", () => {
  it("serves every metric in Prometheus's text format", async () => {
    const response = await internal.text("/metrics");

    expect(response.status).toBe(200);
    expect(response.contentType).toMatch(/^text\/plain; version=0\.0\.4/);
    for (const name of [
      "coincollector_http_request_duration_seconds",
      "coincollector_numista_requests_total",
      "coincollector_numista_request_duration_seconds",
      "coincollector_numista_quota_used",
      "coincollector_numista_quota_limit",
      "coincollector_numista_imports_total",
      "process_cpu_seconds_total",
      "nodejs_eventloop_lag_seconds",
    ]) {
      expect(response.body).toContain(`# TYPE ${name} `);
    }
  });

  it("isn't on the app's port", async () => {
    expect((await api.get("/metrics")).status).toBe(404);
    expect((await api.get("/metrics", { token: null })).status).toBe(403);
  });
});

describe("the Numista quota", () => {
  it("reports the requests used this month, kept in the database", async () => {
    expect(sample(await scrape(), "coincollector_numista_quota_used")).toBe(0);

    for (let i = 0; i < 3; i++) await recordNumistaRequest();

    expect(sample(await scrape(), "coincollector_numista_quota_used")).toBe(3);
  });

  it("reports the monthly limit: 2,000 unless NUMISTA_MONTHLY_QUOTA says otherwise", async () => {
    expect(sample(await scrape(), "coincollector_numista_quota_limit")).toBe(2000);
    vi.stubEnv("NUMISTA_MONTHLY_QUOTA", "5000");
    expect(sample(await scrape(), "coincollector_numista_quota_limit")).toBe(5000);
    vi.stubEnv("NUMISTA_MONTHLY_QUOTA", "lots");
    expect(sample(await scrape(), "coincollector_numista_quota_limit")).toBe(2000);
  });

  it("counts each call by outcome, and against the quota unless it never reached Numista", async () => {
    const before = await scrape();

    observeCall({ operation: "type", outcome: "ok", seconds: 0.2 });
    observeCall({ operation: "type", outcome: "rate_limited", seconds: 0.1 });
    observeCall({ operation: "type", outcome: "unreachable", seconds: 0.01 });
    await vi.waitFor(async () => expect(sample(await scrape(), "coincollector_numista_quota_used")).toBe(2));

    const after = await scrape();
    const calls = (body: string, outcome: string) =>
      sample(body, "coincollector_numista_requests_total", { operation: "type", outcome });
    expect(calls(after, "ok") - calls(before, "ok")).toBe(1);
    expect(calls(after, "rate_limited") - calls(before, "rate_limited")).toBe(1);
    expect(calls(after, "unreachable") - calls(before, "unreachable")).toBe(1);
    const durations = (body: string) =>
      sample(body, "coincollector_numista_request_duration_seconds_count", { operation: "type" });
    expect(durations(after) - durations(before)).toBe(3);
  });
});

describe("imports", () => {
  it("counts each import by outcome", async () => {
    const numista = new FakeNumista().add({ numistaId: 910001, title: "1 Mark - Testland" });
    setNumista(numista);
    const imports = async () => {
      const body = await scrape();
      return Object.fromEntries(
        ["imported", "duplicate", "numista_error", "unusable", "error"].map((outcome) => [
          outcome,
          sample(body, "coincollector_numista_imports_total", { outcome }),
        ]),
      );
    };
    const before = await imports();

    expect((await api.post("/api/numista/types/910001/import", {})).status).toBe(201);
    expect((await api.post("/api/numista/types/910001/import", {})).status).toBe(409);
    numista.failWith(new NumistaUnavailable());
    expect((await api.post("/api/numista/types/910002/import", {})).status).toBe(502);

    const after = await imports();
    expect({
      imported: after.imported - before.imported,
      duplicate: after.duplicate - before.duplicate,
      numista_error: after.numista_error - before.numista_error,
      unusable: after.unusable - before.unusable,
      error: after.error - before.error,
    }).toEqual({ imported: 1, duplicate: 1, numista_error: 1, unusable: 0, error: 0 });
  });
});

describe("refreshes", () => {
  it("counts each refresh by outcome", async () => {
    const numista = new FakeNumista().add({ numistaId: 910101, title: "5 Pence - Testland" });
    setNumista(numista);
    const outcomes = ["refreshed", "not_numista", "not_found", "numista_error", "unusable", "error"];
    const refreshes = async () => {
      const body = await scrape();
      return Object.fromEntries(
        outcomes.map((outcome) => [outcome, sample(body, "coincollector_numista_refreshes_total", { outcome })]),
      );
    };
    const imported = await api.post("/api/numista/types/910101/import", {});
    const handEntered = await api.post("/api/types", { issuer: "Republic of Testland", title: "Token" });
    const before = await refreshes();

    expect((await api.post(`/api/types/${imported.body.type.id}/refresh`, undefined)).status).toBe(200);
    expect((await api.post(`/api/types/${handEntered.body.type.id}/refresh`, undefined)).status).toBe(409);
    expect((await api.post("/api/types/00000000-0000-4000-8000-000000000000/refresh", undefined)).status).toBe(404);
    numista.failWith(new NumistaUnavailable());
    expect((await api.post(`/api/types/${imported.body.type.id}/refresh`, undefined)).status).toBe(502);

    const after = await refreshes();
    expect(Object.fromEntries(outcomes.map((o) => [o, after[o] - before[o]]))).toEqual({
      refreshed: 1,
      not_numista: 1,
      not_found: 1,
      numista_error: 1,
      unusable: 0,
      error: 0,
    });
  });
});

describe("Links", () => {
  it("counts each Link of a hand-entered Type by outcome", async () => {
    const numista = new FakeNumista()
      .add({ numistaId: 910201, title: "10 Pence - Testland" })
      .add({ numistaId: 910202, title: "20 Pence - Testland" });
    setNumista(numista);
    const outcomes = ["linked", "duplicate", "not_hand_entered", "not_found", "numista_error", "unusable", "error"];
    const links = async () => {
      const body = await scrape();
      return Object.fromEntries(
        outcomes.map((outcome) => [outcome, sample(body, "coincollector_numista_links_total", { outcome })]),
      );
    };
    const handEntered = async () =>
      (await api.post("/api/types", { issuer: "Republic of Testland", title: "Token" })).body.type.id;
    const first = await handEntered();
    const second = await handEntered();
    const link = (typeId: string, numistaId: number) => api.post(`/api/types/${typeId}/link`, { numistaId });
    const before = await links();

    expect((await link(first, 910201)).status).toBe(200);
    expect((await link(second, 910201)).status).toBe(409);
    expect((await link(first, 910202)).status).toBe(409);
    expect((await link("00000000-0000-4000-8000-000000000000", 910202)).status).toBe(404);
    numista.failWith(new NumistaUnavailable());
    expect((await link(second, 910202)).status).toBe(502);

    const after = await links();
    expect(Object.fromEntries(outcomes.map((o) => [o, after[o] - before[o]]))).toEqual({
      linked: 1,
      duplicate: 1,
      not_hand_entered: 1,
      not_found: 1,
      numista_error: 1,
      unusable: 0,
      error: 0,
    });
  });
});

describe("the Grafana dashboard (deploy/base/dashboards)", () => {
  it("only queries metrics the app exports", async () => {
    const dashboard = JSON.parse(readFileSync("deploy/base/dashboards/coincollector.json", "utf8"));
    const queries: string[] = [
      ...dashboard.panels.flatMap((panel: { targets?: Array<{ expr: string }> }) => (panel.targets ?? []).map((t) => t.expr)),
      ...dashboard.templating.list.map((variable: { definition?: string }) => variable.definition ?? ""),
    ];
    const used = new Set(
      queries
        .flatMap((query) => query.match(/\b(?:coincollector|process|nodejs)_[a-z0-9_]+/g) ?? [])
        .map((name) => name.replace(/_(bucket|count|sum)$/, "")),
    );
    const body = await scrape();
    const exported = new Set([...body.matchAll(/^# TYPE (\S+) /gm)].map((m) => m[1]));

    expect(used.size).toBeGreaterThan(5);
    expect([...used].filter((name) => !exported.has(name))).toEqual([]);
  });
});
