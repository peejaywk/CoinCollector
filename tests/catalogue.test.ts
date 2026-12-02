import { describe, expect, it } from "vitest";
import { api } from "./support/api";

const MISSING_ID = "6f1d3c1e-8a52-4c38-9c36-0d4f7c1b2a90";

const halfpenny = {
  issuer: "United Kingdom",
  denomination: "½ Penny",
  title: "½ Penny - Elizabeth II (Golden Hind)",
  yearFrom: 1953,
  yearTo: 1970,
  composition: "Bronze",
  weightGrams: 5.67,
  diameterMm: 25.5,
  thicknessMm: 1.5,
  shape: "Round",
  notes: "Golden Hind reverse",
};

async function createType(fields: Record<string, unknown> = halfpenny) {
  const response = await api.post("/api/types", fields);
  expect(response.status).toBe(201);
  return response.body.type;
}

async function addIssue(typeId: string, fields: Record<string, unknown>) {
  const response = await api.post(`/api/types/${typeId}/issues`, fields);
  expect(response.status).toBe(201);
  return response.body.issue;
}

describe("hand-entered Types", () => {
  it("starts with an empty catalogue", async () => {
    expect((await api.get("/api/issuers")).body).toEqual({ issuers: [] });
    expect((await api.get("/api/types")).body).toEqual({ types: [] });
  });

  it("creates a Type with its details and a hand-entered Origin", async () => {
    const type = await createType();

    expect(type).toEqual({
      id: expect.any(String),
      origin: "hand_entered",
      numistaId: null,
      ...halfpenny,
      images: { obverse: null, reverse: null },
      lastRefreshedAt: null,
      issueCount: 0,
      itemCount: 0,
    });

    const read = await api.get(`/api/types/${type.id}`);
    expect(read.status).toBe(200);
    expect(read.body).toEqual({ type, issues: [] });
  });

  it("needs only an issuer and a title", async () => {
    const type = await createType({ issuer: "Republic of Testland", title: "1 Florin" });

    expect(type).toMatchObject({
      issuer: "Republic of Testland",
      title: "1 Florin",
      denomination: null,
      yearFrom: null,
      yearTo: null,
      composition: null,
      weightGrams: null,
      notes: null,
    });
  });

  it("trims text and treats blank optional text as empty", async () => {
    const type = await createType({ issuer: "  Testland ", title: " 1 Florin ", denomination: "  ", notes: "" });

    expect(type).toMatchObject({ issuer: "Testland", title: "1 Florin", denomination: null, notes: null });
  });

  it("can't be given an Origin or N# by hand", async () => {
    const type = await createType({ issuer: "Testland", title: "1 Florin", origin: "numista", numistaId: 1234 });

    expect(type).toMatchObject({ origin: "hand_entered", numistaId: null });
  });

  it.each([
    ["no issuer", { title: "1 Florin" }],
    ["a blank title", { issuer: "Testland", title: "  " }],
    ["a year range that ends before it starts", { issuer: "Testland", title: "1 Florin", yearFrom: 1970, yearTo: 1960 }],
    ["a fractional year", { issuer: "Testland", title: "1 Florin", yearFrom: 1960.5 }],
    ["a weight of zero", { issuer: "Testland", title: "1 Florin", weightGrams: 0 }],
    ["a diameter that isn't a number", { issuer: "Testland", title: "1 Florin", diameterMm: "25" }],
    ["an over-long title", { issuer: "Testland", title: "x".repeat(301) }],
  ])("rejects a Type with %s", async (_, fields) => {
    const response = await api.post("/api/types", fields);

    expect(response.status).toBe(400);
    expect(response.body.error).toEqual(expect.any(String));
    expect((await api.get("/api/types")).body.types).toEqual([]);
  });

  it("rejects a body that isn't JSON", async () => {
    expect((await api.raw("POST", "/api/types", "{nope")).status).toBe(400);
  });

  describe("editing", () => {
    it("changes only the fields it's given", async () => {
      const type = await createType();

      const response = await api.patch(`/api/types/${type.id}`, { title: "½ Penny (Golden Hind)", yearTo: 1967 });
      expect(response.status).toBe(200);
      expect(response.body.type).toEqual({ ...type, title: "½ Penny (Golden Hind)", yearTo: 1967 });

      expect((await api.get(`/api/types/${type.id}`)).body.type).toEqual(response.body.type);
    });

    it("clears optional fields set to null", async () => {
      const type = await createType();

      const response = await api.patch(`/api/types/${type.id}`, { notes: null, weightGrams: null, yearFrom: null });
      expect(response.status).toBe(200);
      expect(response.body.type).toMatchObject({ notes: null, weightGrams: null, yearFrom: null, yearTo: 1970 });
    });

    it("checks the year range against the years already stored", async () => {
      const type = await createType();

      const response = await api.patch(`/api/types/${type.id}`, { yearTo: 1950 });
      expect(response.status).toBe(400);
      expect((await api.get(`/api/types/${type.id}`)).body.type.yearTo).toBe(1970);
    });

    it("rejects clearing the issuer or title", async () => {
      const type = await createType();

      expect((await api.patch(`/api/types/${type.id}`, { issuer: "" })).status).toBe(400);
      expect((await api.patch(`/api/types/${type.id}`, { title: null })).status).toBe(400);
      expect((await api.get(`/api/types/${type.id}`)).body.type).toEqual(type);
    });

    it("returns 404 for a Type that doesn't exist", async () => {
      expect((await api.patch(`/api/types/${MISSING_ID}`, { title: "X" })).status).toBe(404);
      expect((await api.patch("/api/types/not-an-id", { title: "X" })).status).toBe(404);
    });
  });

  describe("deleting", () => {
    it("deletes a Type and its Issues", async () => {
      const type = await createType();
      const issue = await addIssue(type.id, { year: 1967 });
      const other = await createType({ issuer: "Testland", title: "1 Florin" });

      const response = await api.delete(`/api/types/${type.id}`);
      expect(response.status).toBe(204);

      expect((await api.get(`/api/types/${type.id}`)).status).toBe(404);
      expect((await api.get(`/api/issues/${issue.id}`)).status).toBe(404);
      expect((await api.get("/api/types")).body.types.map((t: { id: string }) => t.id)).toEqual([other.id]);
      expect((await api.get("/api/issuers")).body.issuers).toEqual([{ name: "Testland", typeCount: 1 }]);
    });

    it("returns 404 for a Type that doesn't exist", async () => {
      expect((await api.delete(`/api/types/${MISSING_ID}`)).status).toBe(404);
      expect((await api.delete("/api/types/not-an-id")).status).toBe(404);
    });
  });
});

describe("hand-entered Issues", () => {
  it("adds a dated Issue with a hand-entered Origin", async () => {
    const type = await createType();

    const issue = await addIssue(type.id, { year: 1967, mintMark: "H", mintage: 146_490_400, comment: "Heaton" });
    expect(issue).toEqual({
      id: expect.any(String),
      typeId: type.id,
      origin: "hand_entered",
      numistaIssueId: null,
      dated: true,
      year: 1967,
      yearFrom: null,
      yearTo: null,
      mintMark: "H",
      mintage: 146_490_400,
      comment: "Heaton",
      removedFromNumistaAt: null,
      unmatchedOnLinkAt: null,
      itemCount: 0,
    });

    const read = await api.get(`/api/types/${type.id}`);
    expect(read.body.issues).toEqual([issue]);
    expect(read.body.type.issueCount).toBe(1);
  });

  it("adds an undated Issue with a year range", async () => {
    const type = await createType();

    const issue = await addIssue(type.id, { yearFrom: 1953, yearTo: 1970 });
    expect(issue).toMatchObject({
      dated: false,
      year: null,
      yearFrom: 1953,
      yearTo: 1970,
      mintMark: null,
      mintage: null,
      comment: null,
    });
  });

  it("keeps mintages beyond 32-bit integers", async () => {
    const type = await createType();

    const issue = await addIssue(type.id, { year: 1982, mintage: 10_712_525_000 });
    expect((await api.get(`/api/issues/${issue.id}`)).body.issue.mintage).toBe(10_712_525_000);
  });

  it.each([
    ["no year or year range", {}],
    ["both a year and a year range", { year: 1967, yearFrom: 1953, yearTo: 1970 }],
    ["a year range with no end", { yearFrom: 1953 }],
    ["a year range that ends before it starts", { yearFrom: 1970, yearTo: 1953 }],
    ["a negative mintage", { year: 1967, mintage: -1 }],
    ["a fractional mintage", { year: 1967, mintage: 1.5 }],
    ["an over-long mint mark", { year: 1967, mintMark: "x".repeat(21) }],
  ])("rejects an Issue with %s", async (_, fields) => {
    const type = await createType();

    const response = await api.post(`/api/types/${type.id}/issues`, fields);
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual(expect.any(String));
    expect((await api.get(`/api/types/${type.id}`)).body.issues).toEqual([]);
  });

  it("returns 404 when adding an Issue to a Type that doesn't exist", async () => {
    expect((await api.post(`/api/types/${MISSING_ID}/issues`, { year: 1967 })).status).toBe(404);
    expect((await api.post("/api/types/not-an-id/issues", { year: 1967 })).status).toBe(404);
  });

  it("reads an Issue with its Type", async () => {
    const type = await createType();
    const issue = await addIssue(type.id, { year: 1967 });

    const response = await api.get(`/api/issues/${issue.id}`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ issue, type: { ...type, issueCount: 1 } });

    expect((await api.get(`/api/issues/${MISSING_ID}`)).status).toBe(404);
    expect((await api.get("/api/issues/not-an-id")).status).toBe(404);
  });

  describe("editing", () => {
    it("changes only the fields it's given", async () => {
      const type = await createType();
      const issue = await addIssue(type.id, { year: 1967, mintMark: "H", comment: "Heaton" });

      const response = await api.patch(`/api/issues/${issue.id}`, { mintage: 1000, comment: null });
      expect(response.status).toBe(200);
      expect(response.body.issue).toEqual({ ...issue, mintage: 1000, comment: null });

      expect((await api.get(`/api/issues/${issue.id}`)).body.issue).toEqual(response.body.issue);
    });

    it("turns a dated Issue into an undated one and back", async () => {
      const type = await createType();
      const issue = await addIssue(type.id, { year: 1967, mintMark: "H" });

      const undated = await api.patch(`/api/issues/${issue.id}`, { yearFrom: 1953, yearTo: 1970 });
      expect(undated.status).toBe(200);
      expect(undated.body.issue).toMatchObject({ dated: false, year: null, yearFrom: 1953, yearTo: 1970, mintMark: "H" });

      const dated = await api.patch(`/api/issues/${issue.id}`, { year: 1960 });
      expect(dated.body.issue).toMatchObject({ dated: true, year: 1960, yearFrom: null, yearTo: null });
    });

    it("rejects incomplete or contradictory dating and keeps the Issue as it was", async () => {
      const type = await createType();
      const issue = await addIssue(type.id, { year: 1967 });

      expect((await api.patch(`/api/issues/${issue.id}`, { yearFrom: 1953 })).status).toBe(400);
      expect((await api.patch(`/api/issues/${issue.id}`, { year: null })).status).toBe(400);
      expect((await api.patch(`/api/issues/${issue.id}`, { year: 1960, yearTo: 1970 })).status).toBe(400);
      expect((await api.get(`/api/issues/${issue.id}`)).body.issue).toEqual(issue);
    });

    it("returns 404 for an Issue that doesn't exist", async () => {
      expect((await api.patch(`/api/issues/${MISSING_ID}`, { comment: "X" })).status).toBe(404);
      expect((await api.patch("/api/issues/not-an-id", { comment: "X" })).status).toBe(404);
    });
  });

  describe("deleting", () => {
    it("deletes an Issue and leaves its Type and other Issues alone", async () => {
      const type = await createType();
      const keep = await addIssue(type.id, { year: 1966 });
      const remove = await addIssue(type.id, { year: 1967 });

      const response = await api.delete(`/api/issues/${remove.id}`);
      expect(response.status).toBe(204);

      expect((await api.get(`/api/issues/${remove.id}`)).status).toBe(404);
      const read = await api.get(`/api/types/${type.id}`);
      expect(read.body.issues).toEqual([keep]);
      expect(read.body.type.issueCount).toBe(1);
    });

    it("returns 404 for an Issue that doesn't exist", async () => {
      expect((await api.delete(`/api/issues/${MISSING_ID}`)).status).toBe(404);
      expect((await api.delete("/api/issues/not-an-id")).status).toBe(404);
    });
  });
});

describe("browsing the catalogue", () => {
  it("lists issuers alphabetically, ignoring case, with how many Types each has", async () => {
    await createType({ issuer: "United Kingdom", title: "1 Penny" });
    await createType({ issuer: "Republic of Testland", title: "1 Florin" });
    await createType({ issuer: "United Kingdom", title: "½ Penny" });
    await createType({ issuer: "australia", title: "1 Cent" });

    expect((await api.get("/api/issuers")).body.issuers).toEqual([
      { name: "australia", typeCount: 1 },
      { name: "Republic of Testland", typeCount: 1 },
      { name: "United Kingdom", typeCount: 2 },
    ]);
  });

  it("lists one issuer's Types by title, then by first year, with how many Issues each has", async () => {
    const pennyLater = await createType({ issuer: "United Kingdom", title: "1 Penny", yearFrom: 1971 });
    const pennyEarlier = await createType({ issuer: "United Kingdom", title: "1 penny", yearFrom: 1953 });
    const twoPence = await createType({ issuer: "United Kingdom", title: "2 Pence" });
    const florin = await createType({ issuer: "Republic of Testland", title: "1 Florin" });
    await addIssue(pennyLater.id, { year: 1971 });
    await addIssue(pennyLater.id, { year: 1973 });

    const response = await api.get(`/api/types?issuer=${encodeURIComponent("United Kingdom")}`);
    expect(response.status).toBe(200);
    expect(response.body.types.map((t: { id: string; issueCount: number }) => [t.id, t.issueCount])).toEqual([
      [pennyEarlier.id, 0],
      [pennyLater.id, 2],
      [twoPence.id, 0],
    ]);

    const all = await api.get("/api/types");
    expect(all.body.types.map((t: { id: string }) => t.id)).toEqual([
      florin.id,
      pennyEarlier.id,
      pennyLater.id,
      twoPence.id,
    ]);

    expect((await api.get("/api/types?issuer=Nowhere")).body.types).toEqual([]);
  });

  it("lists a Type's Issues by year, undated ones by their first year, then by mint mark", async () => {
    const type = await createType();
    const i1967H = await addIssue(type.id, { year: 1967, mintMark: "H" });
    const i1953 = await addIssue(type.id, { year: 1953 });
    const undated = await addIssue(type.id, { yearFrom: 1953, yearTo: 1970 });
    const i1967 = await addIssue(type.id, { year: 1967 });

    const response = await api.get(`/api/types/${type.id}`);
    expect(response.body.issues.map((i: { id: string }) => i.id)).toEqual([i1953.id, undated.id, i1967.id, i1967H.id]);
  });

  it("follows an issuer rename into the new issuer", async () => {
    const type = await createType({ issuer: "Testland", title: "1 Florin" });

    await api.patch(`/api/types/${type.id}`, { issuer: "Republic of Testland" });

    expect((await api.get("/api/issuers")).body.issuers).toEqual([{ name: "Republic of Testland", typeCount: 1 }]);
    expect((await api.get("/api/types?issuer=Testland")).body.types).toEqual([]);
  });

  it("returns 404 for a Type that doesn't exist", async () => {
    expect((await api.get(`/api/types/${MISSING_ID}`)).status).toBe(404);
    expect((await api.get("/api/types/not-an-id")).status).toBe(404);
  });
});
