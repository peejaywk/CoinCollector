import { describe, expect, it } from "vitest";
import { createDatabase, setDb } from "@/db/client";
import { internal } from "./support/api";

describe("health", () => {
  it("reports live without touching the database", async () => {
    setDb(createDatabase("postgres://nobody:nothing@127.0.0.1:1/none"));

    const response = await internal.get("/api/health/live");
    expect(response).toEqual({ status: 200, body: { status: "ok" } });
  });

  it("reports ready when the database is reachable", async () => {
    const response = await internal.get("/api/health/ready");
    expect(response).toEqual({ status: 200, body: { status: "ok", checks: { database: "ok" } } });
  });

  it("reports not ready when the database is unreachable", async () => {
    const unreachable = createDatabase("postgres://nobody:nothing@127.0.0.1:1/none");
    setDb(unreachable);

    const response = await internal.get("/api/health/ready");
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "unavailable", checks: { database: "unreachable" } });
    await unreachable.$client.end();
  });
});
