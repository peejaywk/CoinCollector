import { describe, expect, it, vi } from "vitest";
import { accessToken, api, internal, testAccess } from "./support/api";

const forbidden = { status: 403, body: { error: expect.any(String) } };

describe("Cloudflare Access", () => {
  it("lets the collector in with a valid Access token", async () => {
    const response = await api.get("/api/locations");
    expect(response).toEqual({ status: 200, body: { locations: [] } });
  });

  it("accepts the collector's email in any case", async () => {
    const token = await accessToken({ email: "Collector@Example.COM" });
    expect((await api.get("/api/locations", { token })).status).toBe(200);
  });

  it("accepts the audience as a plain string as well as a list", async () => {
    const token = await accessToken({ audience: testAccess.audience });
    expect((await api.get("/api/locations", { token })).status).toBe(200);
  });

  describe("rejects a request", () => {
    it("without a token, on API routes, pages and static assets alike", async () => {
      const id = "6f1d3c1e-8a52-4c38-9c36-0d4f7c1b2a90";
      for (const path of [
        "/api/locations",
        `/api/locations/${id}`,
        "/api/issuers",
        "/api/types",
        `/api/types/${id}`,
        `/api/types/${id}/issues`,
        `/api/issues/${id}`,
        "/api/goals",
        `/api/goals/${id}`,
        "/",
        "/locations",
        "/goals",
        "/catalogue",
        "/catalogue/types/new",
        `/catalogue/types/${id}`,
        "/_next/static/chunks/app.js",
        "/favicon.ico",
      ]) {
        expect(await api.get(path, { token: null }), path).toEqual(forbidden);
      }
    });

    it("that would change data, and doesn't change it", async () => {
      expect(await api.post("/api/locations", { name: "Album 2" }, { token: null })).toEqual(forbidden);
      expect((await api.get("/api/locations")).body.locations).toEqual([]);

      const type = { issuer: "Republic of Testland", title: "1 Florin", denomination: "1 Florin" };
      expect(await api.post("/api/types", type, { token: null })).toEqual(forbidden);
      expect((await api.get("/api/types")).body.types).toEqual([]);
    });

    it.each([
      ["an empty token", async () => ""],
      ["a token that isn't a JWT", async () => "not-a-token"],
      ["an expired token", () => accessToken({ expiresIn: -60 })],
      ["a token signed with another key", () => accessToken({ signedBy: "stranger" })],
      ["a token signed with a key not in Cloudflare's key set", () => accessToken({ signedBy: "stranger", keyId: "unknown-key" })],
      ["a token for another Access application", () => accessToken({ audience: ["another-application-aud"] })],
      ["a token from another Cloudflare team", () => accessToken({ issuer: "https://someone-else.cloudflareaccess.com" })],
      ["a token for someone other than the collector", () => accessToken({ email: "intruder@example.com" })],
      ["a token with no email, such as a service token", () => accessToken({ email: null })],
    ])("with %s", async (_, token) => {
      expect(await api.get("/api/locations", { token: await token() })).toEqual(forbidden);
    });

    it("with an unsigned token", async () => {
      const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");
      const [, payload] = (await accessToken()).split(".");
      const unsigned = `${encode({ alg: "none", typ: "JWT" })}.${payload}.`;
      expect(await api.get("/api/locations", { token: unsigned })).toEqual(forbidden);
    });

    it("with a valid token in a cookie instead of the Access header", async () => {
      const response = await api.get("/api/locations", {
        token: null,
        headers: { cookie: `CF_Authorization=${await accessToken()}` },
      });
      expect(response).toEqual(forbidden);
    });
  });

  describe("health endpoints", () => {
    it("answer on the internal port without a token", async () => {
      expect(await internal.get("/api/health/live")).toEqual({ status: 200, body: { status: "ok" } });
    });

    it("aren't served on the app's port, even with a token", async () => {
      expect(await api.get("/api/health/live", { token: null })).toEqual(forbidden);
      expect((await api.get("/api/health/live")).status).toBe(404);
    });

    it("are the only thing on the internal port", async () => {
      expect((await internal.get("/api/locations")).status).toBe(404);
    });
  });

  describe("configuration", () => {
    it.each(["CF_ACCESS_TEAM_DOMAIN", "CF_ACCESS_AUD", "COLLECTOR_EMAIL"])(
      "rejects every request when %s is missing",
      async (name) => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.stubEnv(name, undefined);
        const response = await api.get("/api/locations");
        expect(response.status).toBe(500);
        expect(response.body.error).toBe("Access isn't configured");
      },
    );

    it("rejects every request when the team domain isn't https", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.stubEnv("CF_ACCESS_TEAM_DOMAIN", "http://coincollector-test.cloudflareaccess.com");
      expect((await api.get("/api/locations")).status).toBe(500);
    });
  });

  describe("development bypass", () => {
    it("lets requests in without a token under next dev", async () => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("CF_ACCESS_DEV_BYPASS", "true");
      expect((await api.get("/api/locations", { token: null })).status).toBe(200);
    });

    it.each(["production", "test"])("refuses to work when NODE_ENV is %s, and rejects every request", async (nodeEnv) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.stubEnv("NODE_ENV", nodeEnv);
      vi.stubEnv("CF_ACCESS_DEV_BYPASS", "true");
      expect((await api.get("/api/locations", { token: null })).status).toBe(500);
      // Even the collector's valid token doesn't get through a misconfigured app.
      expect((await api.get("/api/locations")).status).toBe(500);
    });
  });
});
