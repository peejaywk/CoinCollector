import { describe, expect, it } from "vitest";
import { api } from "./support/api";

async function createLocation(name: string) {
  const response = await api.post("/api/locations", { name });
  expect(response.status).toBe(201);
  return response.body.location as { id: string; name: string };
}

describe("Locations", () => {
  it("starts with no Locations", async () => {
    const response = await api.get("/api/locations");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ locations: [] });
  });

  it("creates a Location and lists it", async () => {
    const created = await createLocation("Album 2");
    expect(created).toEqual({ id: expect.any(String), name: "Album 2" });

    const response = await api.get("/api/locations");
    expect(response.body.locations).toEqual([{ ...created, itemCount: 0 }]);
  });

  it("lists Locations alphabetically, ignoring case", async () => {
    await createLocation("coin tray A");
    await createLocation("Album 2");
    await createLocation("Bank box");

    const response = await api.get("/api/locations");
    expect(response.body.locations.map((l: { name: string }) => l.name)).toEqual([
      "Album 2",
      "Bank box",
      "coin tray A",
    ]);
  });

  it("trims whitespace from names", async () => {
    const created = await createLocation("  Album 2  ");
    expect(created.name).toBe("Album 2");
  });

  it.each([
    ["empty", ""],
    ["blank", "   "],
    ["too long", "x".repeat(101)],
  ])("rejects a %s name", async (_, name) => {
    const response = await api.post("/api/locations", { name });
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual(expect.any(String));
    expect((await api.get("/api/locations")).body.locations).toEqual([]);
  });

  it("rejects a missing name and a body that isn't JSON", async () => {
    expect((await api.post("/api/locations", {})).status).toBe(400);
    expect((await api.raw("POST", "/api/locations", "{not json")).status).toBe(400);
  });

  it("rejects a duplicate name, ignoring case and surrounding spaces", async () => {
    await createLocation("Album 2");

    for (const name of ["Album 2", "album 2", " ALBUM 2 "]) {
      const response = await api.post("/api/locations", { name });
      expect(response.status).toBe(409);
      expect(response.body.error).toContain("already a Location");
    }
    expect((await api.get("/api/locations")).body.locations).toHaveLength(1);
  });

  describe("renaming", () => {
    it("renames a Location", async () => {
      const album = await createLocation("Album 2");

      const response = await api.patch(`/api/locations/${album.id}`, { name: "Album 3" });
      expect(response.status).toBe(200);
      expect(response.body.location).toEqual({ id: album.id, name: "Album 3" });

      expect((await api.get("/api/locations")).body.locations).toEqual([{ id: album.id, name: "Album 3", itemCount: 0 }]);
    });

    it("lets a Location change only the case of its own name", async () => {
      const album = await createLocation("album 2");

      const response = await api.patch(`/api/locations/${album.id}`, { name: "Album 2" });
      expect(response.status).toBe(200);
      expect(response.body.location.name).toBe("Album 2");
    });

    it("rejects renaming to another Location's name", async () => {
      await createLocation("Album 2");
      const tray = await createLocation("Coin tray A");

      const response = await api.patch(`/api/locations/${tray.id}`, { name: "ALBUM 2" });
      expect(response.status).toBe(409);
      expect((await api.get("/api/locations")).body.locations.map((l: { name: string }) => l.name)).toEqual([
        "Album 2",
        "Coin tray A",
      ]);
    });

    it("rejects an invalid new name", async () => {
      const album = await createLocation("Album 2");

      const response = await api.patch(`/api/locations/${album.id}`, { name: " " });
      expect(response.status).toBe(400);
      expect((await api.get("/api/locations")).body.locations[0].name).toBe("Album 2");
    });

    it("returns 404 for a Location that doesn't exist", async () => {
      const missing = await api.patch("/api/locations/6f1d3c1e-8a52-4c38-9c36-0d4f7c1b2a90", { name: "X" });
      expect(missing.status).toBe(404);

      const malformed = await api.patch("/api/locations/not-an-id", { name: "X" });
      expect(malformed.status).toBe(404);
    });
  });

  describe("deleting", () => {
    it("deletes a Location that holds no Items", async () => {
      const album = await createLocation("Album 2");
      const tray = await createLocation("Coin tray A");

      expect((await api.delete(`/api/locations/${album.id}`)).status).toBe(204);

      expect((await api.get("/api/locations")).body.locations).toEqual([{ ...tray, itemCount: 0 }]);
      expect((await api.get(`/api/locations/${album.id}`)).status).toBe(404);
    });

    it("returns 404 for a Location that doesn't exist", async () => {
      expect((await api.delete("/api/locations/6f1d3c1e-8a52-4c38-9c36-0d4f7c1b2a90")).status).toBe(404);
      expect((await api.delete("/api/locations/not-an-id")).status).toBe(404);
    });
  });
});
