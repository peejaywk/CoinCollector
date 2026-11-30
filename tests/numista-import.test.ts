// Searching Numista and importing Types, through the API, with an in-memory fake of Numista
// loaded with made-up Types. No real Numista data, and no calls to Numista.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  NumistaNotConfigured,
  NumistaRateLimited,
  NumistaUnavailable,
  type NumistaIssue,
  type NumistaType,
} from "@/numista/gateway";
import { setNumista } from "@/numista/numista";
import { api } from "./support/api";
import { FakeNumista } from "./support/fake-numista";

const florin: NumistaType = {
  numistaId: 900001,
  title: "1 Florin - Queen Testa I",
  issuer: "Republic of Testland",
  denomination: "1 Florin",
  yearFrom: 1950,
  yearTo: 1955,
  composition: "Cupronickel",
  weightGrams: 11.3,
  diameterMm: 28.5,
  thicknessMm: 2.1,
  shape: "Round",
  obverse: {
    url: "https://en.numista.com/catalogue/photos/testland/obverse-original.jpg",
    thumbnailUrl: "https://en.numista.com/catalogue/photos/testland/obverse-180.jpg",
    copyright: "Example Coin Photos",
    copyrightUrl: "https://photos.example.com",
    licenceName: "CC BY-NC-SA",
    licenceUrl: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
  },
  reverse: {
    url: "https://en.numista.com/catalogue/photos/testland/reverse-original.jpg",
    thumbnailUrl: null,
    copyright: "Example Coin Photos",
    copyrightUrl: null,
    licenceName: null,
    licenceUrl: null,
  },
};

const florinIssues: NumistaIssue[] = [
  { numistaIssueId: 7001, year: 1950, yearFrom: null, yearTo: null, mintMark: null, mintage: 1_200_000, comment: null },
  { numistaIssueId: 7002, year: 1951, yearFrom: null, yearTo: null, mintMark: "T", mintage: 5_000_000_000, comment: "Proof only" },
  { numistaIssueId: 7003, year: null, yearFrom: 1952, yearTo: 1955, mintMark: null, mintage: null, comment: "Undated" },
];

let numista: FakeNumista;

beforeEach(() => {
  numista = new FakeNumista()
    .add(florin, florinIssues, [{ catalogue: "KM", number: "12" }])
    .add({ numistaId: 900002, title: "2 Florins - Queen Testa I", yearFrom: 1950, yearTo: 1950 }, [], [
      { catalogue: "KM", number: "13" },
    ])
    .add({ numistaId: 900003, title: "1 Shilling - King Mock II", issuer: "Kingdom of Mockovia" });
  setNumista(numista);
});

afterEach(() => setNumista(undefined));

async function importType(numistaId: number) {
  const response = await api.post(`/api/numista/types/${numistaId}/import`, {});
  expect(response.status).toBe(201);
  return response.body;
}

describe("searching Numista", () => {
  it("finds Types by text, with their N#, title, issuer, year range and thumbnail", async () => {
    const response = await api.get("/api/numista/types?q=florin testa");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      total: 2,
      page: 1,
      pageSize: 20,
      types: [
        {
          numistaId: 900001,
          title: "1 Florin - Queen Testa I",
          issuer: "Republic of Testland",
          yearFrom: 1950,
          yearTo: 1955,
          thumbnailUrl: "https://en.numista.com/catalogue/photos/testland/obverse-180.jpg",
          typeId: null,
        },
        {
          numistaId: 900002,
          title: "2 Florins - Queen Testa I",
          issuer: "Republic of Testland",
          yearFrom: 1950,
          yearTo: 1950,
          thumbnailUrl: null,
          typeId: null,
        },
      ],
    });
  });

  it("finds Types by catalogue reference", async () => {
    const response = await api.get("/api/numista/types?catalogue=km&number=13");

    expect(response.status).toBe(200);
    expect(response.body.types.map((t: { numistaId: number }) => t.numistaId)).toEqual([900002]);
  });

  it("marks results that are already in the catalogue", async () => {
    const { type } = await importType(900001);

    const response = await api.get("/api/numista/types?q=florin");
    expect(response.body.types.map((t: { typeId: string | null }) => t.typeId)).toEqual([type.id, null]);
  });

  it.each([
    ["nothing to search for", "/api/numista/types?q=%20"],
    ["a catalogue without a number", "/api/numista/types?catalogue=KM"],
    ["a number without a catalogue", "/api/numista/types?number=12"],
  ])("rejects a search with %s", async (_, path) => {
    const response = await api.get(path);
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual(expect.any(String));
    expect(numista.calls).toEqual([]);
  });

  it("says when a catalogue code is unknown", async () => {
    const response = await api.get("/api/numista/types?catalogue=XYZ&number=1");
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/XYZ/);
  });

  it("needs the collector's Access token", async () => {
    expect((await api.get("/api/numista/types?q=florin", { token: null })).status).toBe(403);
    expect(numista.calls).toEqual([]);
  });
});

describe("importing a Type", () => {
  it("copies the Type and all its Issues, with Origin Numista and Numista's ids", async () => {
    const { type, issues } = await importType(900001);

    expect(type).toEqual({
      id: expect.any(String),
      origin: "numista",
      numistaId: 900001,
      issuer: "Republic of Testland",
      title: "1 Florin - Queen Testa I",
      denomination: "1 Florin",
      yearFrom: 1950,
      yearTo: 1955,
      composition: "Cupronickel",
      weightGrams: 11.3,
      diameterMm: 28.5,
      thicknessMm: 2.1,
      shape: "Round",
      notes: null,
      images: { obverse: florin.obverse, reverse: florin.reverse },
      lastRefreshedAt: expect.any(String),
      issueCount: 3,
      itemCount: 0,
    });
    expect(issues).toEqual([
      expect.objectContaining({ origin: "numista", dated: true, year: 1950, mintage: 1_200_000, mintMark: null }),
      expect.objectContaining({ origin: "numista", dated: true, year: 1951, mintMark: "T", comment: "Proof only" }),
      expect.objectContaining({ origin: "numista", dated: false, yearFrom: 1952, yearTo: 1955, comment: "Undated" }),
    ]);
    expect(issues.map((i: { numistaIssueId: number }) => i.numistaIssueId)).toEqual([7001, 7002, 7003]);

    expect((await api.get(`/api/types/${type.id}`)).body).toEqual({ type, issues });
    expect((await api.get("/api/issuers")).body.issuers).toEqual([{ name: "Republic of Testland", typeCount: 1 }]);
  });

  it("imports a Type with no Issues", async () => {
    const { type, issues } = await importType(900003);
    expect(type).toMatchObject({ origin: "numista", numistaId: 900003, issueCount: 0, images: { obverse: null, reverse: null } });
    expect(issues).toEqual([]);
  });

  it("gives an undated Issue with no years the Type's year range", async () => {
    numista.add({ numistaId: 900004, title: "Token", yearFrom: 1890, yearTo: 1899 }, [
      { numistaIssueId: 7101, year: null, yearFrom: null, yearTo: null, mintMark: null, mintage: null, comment: null },
    ]);

    const { issues } = await importType(900004);
    expect(issues).toEqual([expect.objectContaining({ dated: false, yearFrom: 1890, yearTo: 1899 })]);
  });

  it("refuses an Issue it can't date, and imports nothing", async () => {
    numista.add({ numistaId: 900005, title: "Undated token" }, [
      { numistaIssueId: 7201, year: null, yearFrom: null, yearTo: null, mintMark: null, mintage: null, comment: null },
    ]);

    const response = await api.post("/api/numista/types/900005/import", {});
    expect(response.status).toBe(422);
    expect((await api.get("/api/types")).body.types).toEqual([]);
  });

  it("refuses an N# that's already in the catalogue, with a link to the existing Type", async () => {
    const { type } = await importType(900001);
    numista.calls.length = 0;

    const response = await api.post("/api/numista/types/900001/import", {});
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "N# 900001 is already in the catalogue", typeId: type.id });
    expect(numista.calls).toEqual([]); // no quota spent
    expect((await api.get("/api/types")).body.types).toHaveLength(1);
  });

  it("returns 404 for an N# Numista doesn't have", async () => {
    const response = await api.post("/api/numista/types/123/import", {});
    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Numista has no Type N# 123");
    expect((await api.post("/api/numista/types/not-a-number/import", {})).status).toBe(404);
  });
});

describe("imported Types are read-only", () => {
  it("refuses edits to the Type and its Issues", async () => {
    const { type, issues } = await importType(900001);

    const editType = await api.patch(`/api/types/${type.id}`, { title: "Changed" });
    expect(editType.status).toBe(409);
    expect(editType.body.error).toMatch(/imported from Numista/);
    expect((await api.patch(`/api/issues/${issues[0].id}`, { mintage: 1 })).status).toBe(409);
    expect((await api.delete(`/api/issues/${issues[0].id}`)).status).toBe(409);

    expect((await api.get(`/api/types/${type.id}`)).body).toEqual({ type, issues });
  });

  it("still lets the collector add, edit and delete their own Issues", async () => {
    const { type } = await importType(900001);

    const added = await api.post(`/api/types/${type.id}/issues`, { year: 1953, mintMark: "X", comment: "My variety" });
    expect(added.status).toBe(201);
    expect(added.body.issue).toMatchObject({ origin: "hand_entered", year: 1953 });

    expect((await api.patch(`/api/issues/${added.body.issue.id}`, { comment: "Off-centre" })).status).toBe(200);
    expect((await api.get(`/api/types/${type.id}`)).body.type.issueCount).toBe(4);
    expect((await api.delete(`/api/issues/${added.body.issue.id}`)).status).toBe(204);
  });

  it("takes Items on its imported Issues, counts them, and isn't deleted while it has any", async () => {
    const { type, issues } = await importType(900001);

    const item = await api.post(`/api/issues/${issues[1].id}/items`, { grade: "VF" });
    expect(item.status).toBe(201);

    const read = (await api.get(`/api/types/${type.id}`)).body;
    expect(read.type.itemCount).toBe(1);
    expect(read.issues.map((i: { itemCount: number }) => i.itemCount)).toEqual([0, 1, 0]);

    expect((await api.delete(`/api/types/${type.id}`)).status).toBe(409);
    expect((await api.delete(`/api/items/${item.body.item.id}`)).status).toBe(204);
    expect((await api.delete(`/api/types/${type.id}`)).status).toBe(204);
  });

  it("can be deleted as a whole, and imported again", async () => {
    const { type } = await importType(900001);

    expect((await api.delete(`/api/types/${type.id}`)).status).toBe(204);
    await importType(900001);
  });
});

describe("when Numista can't help", () => {
  it.each([
    ["its limit is reached (HTTP 429)", new NumistaRateLimited(), 429, /request limit/],
    ["it's down", new NumistaUnavailable("HTTP 503"), 502, /isn't responding/],
    ["no API key is configured", new NumistaNotConfigured("Numista isn't set up"), 503, /isn't set up/],
  ])("says so clearly when %s", async (_, error, status, message) => {
    numista.failWith(error);

    const search = await api.get("/api/numista/types?q=florin");
    expect(search.status).toBe(status);
    expect(search.body.error).toMatch(message);

    const imported = await api.post("/api/numista/types/900001/import", {});
    expect(imported.status).toBe(status);
    expect(imported.body.error).toMatch(message);
    expect((await api.get("/api/types")).body.types).toEqual([]);
  });

  it("explains that the API key is missing when none is configured", async () => {
    setNumista(undefined);
    const response = await api.get("/api/numista/types?q=florin");
    expect(response.status).toBe(503);
    expect(response.body.error).toMatch(/NUMISTA_API_KEY/);
  });
});
