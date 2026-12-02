// Refreshing an imported Type from Numista, through the API. The in-memory fake of Numista is
// loaded with a made-up Type, which each test then changes to stand for Numista's corrections,
// new Issues and dropped Issues. No real Numista data, and no calls to Numista.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NumistaRateLimited, type NumistaIssue, type NumistaType } from "@/numista/gateway";
import { setNumista } from "@/numista/numista";
import { api } from "./support/api";
import { FakeNumista } from "./support/fake-numista";

const crown: NumistaType = {
  numistaId: 910001,
  title: "1 Crown - Duke Placeholder",
  issuer: "Duchy of Exampleton",
  denomination: "1 Crown",
  yearFrom: 1970,
  yearTo: 1975,
  composition: "Silver",
  weightGrams: 28.3,
  diameterMm: 38.6,
  thicknessMm: 2.9,
  shape: "Round",
  obverse: {
    url: "https://en.numista.com/catalogue/photos/exampleton/crown-obverse.jpg",
    thumbnailUrl: "https://en.numista.com/catalogue/photos/exampleton/crown-obverse-180.jpg",
    copyright: "Sample Photographer",
    copyrightUrl: null,
    licenceName: null,
    licenceUrl: null,
  },
  reverse: null,
};

function issue(numistaIssueId: number, year: number, fields: Partial<NumistaIssue> = {}): NumistaIssue {
  return { numistaIssueId, year, yearFrom: null, yearTo: null, mintMark: null, mintage: null, comment: null, ...fields };
}

const crownIssues = [issue(8001, 1970, { mintage: 50_000 }), issue(8002, 1972), issue(8003, 1975, { mintMark: "E" })];

let numista: FakeNumista;

beforeEach(() => {
  numista = new FakeNumista().add(crown, crownIssues);
  setNumista(numista);
});

afterEach(() => {
  setNumista(undefined);
  vi.useRealTimers();
});

/** Imports the made-up Crown and returns it, with its Issues keyed by Numista's Issue id. */
async function importCrown() {
  const response = await api.post(`/api/numista/types/${crown.numistaId}/import`, {});
  expect(response.status).toBe(201);
  const byNumistaId = Object.fromEntries(
    response.body.issues.map((i: { numistaIssueId: number; id: string }) => [i.numistaIssueId, i]),
  );
  return { type: response.body.type, issues: response.body.issues, byNumistaId };
}

async function refresh(typeId: string) {
  return api.post(`/api/types/${typeId}/refresh`, undefined);
}

async function addItem(issueId: string, fields: Record<string, unknown> = { grade: "VF" }) {
  const response = await api.post(`/api/issues/${issueId}/items`, fields);
  expect(response.status).toBe(201);
  return response.body.item;
}

async function addHandIssue(typeId: string, fields: Record<string, unknown>) {
  const response = await api.post(`/api/types/${typeId}/issues`, fields);
  expect(response.status).toBe(201);
  return response.body.issue;
}

describe("refreshing an imported Type", () => {
  it("shows when the Type was last refreshed, and moves it on with each refresh", async () => {
    // Only Date is faked, so the database and the Access check run on real timers.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-01T10:00:00Z"));
    const { type } = await importCrown();
    expect(type.lastRefreshedAt).toBe("2026-03-01T10:00:00.000Z");

    vi.setSystemTime(new Date("2026-04-15T18:30:00Z"));
    const response = await refresh(type.id);

    expect(response.status).toBe(200);
    expect(response.body.type.lastRefreshedAt).toBe("2026-04-15T18:30:00.000Z");
    expect((await api.get(`/api/types/${type.id}`)).body.type.lastRefreshedAt).toBe(response.body.type.lastRefreshedAt);
  });

  it("changes nothing else when Numista hasn't changed", async () => {
    const { type, issues } = await importCrown();

    const response = await refresh(type.id);

    expect(response.body.changes).toEqual({ added: 0, updated: 0, removed: 0, flagged: 0 });
    expect(response.body.type).toEqual({ ...type, lastRefreshedAt: expect.any(String) });
    expect(response.body.issues).toEqual(issues);
  });

  it("updates the Type's details and photo credits to Numista's", async () => {
    const { type } = await importCrown();
    numista.add({
      ...crown,
      title: "1 Crown - Duke Placeholder I",
      issuer: "Grand Duchy of Exampleton",
      composition: "Silver (.925)",
      weightGrams: 28.28,
      obverse: null,
      reverse: {
        url: "https://en.numista.com/catalogue/photos/exampleton/crown-reverse.jpg",
        thumbnailUrl: null,
        copyright: "Another Sample Photographer",
        copyrightUrl: "https://photos.example.org",
        licenceName: "CC BY",
        licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
      },
    });

    const response = await refresh(type.id);

    expect(response.status).toBe(200);
    expect(response.body.type).toMatchObject({
      id: type.id,
      origin: "numista",
      numistaId: crown.numistaId,
      title: "1 Crown - Duke Placeholder I",
      issuer: "Grand Duchy of Exampleton",
      composition: "Silver (.925)",
      weightGrams: 28.28,
      notes: null,
      images: {
        obverse: null,
        reverse: {
          url: "https://en.numista.com/catalogue/photos/exampleton/crown-reverse.jpg",
          thumbnailUrl: null,
          copyright: "Another Sample Photographer",
          copyrightUrl: "https://photos.example.org",
          licenceName: "CC BY",
          licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
        },
      },
    });
    expect((await api.get("/api/issuers")).body.issuers).toEqual([{ name: "Grand Duchy of Exampleton", typeCount: 1 }]);
  });

  it("updates its Numista Issues in place, so their Items stay attached", async () => {
    const { type, byNumistaId } = await importCrown();
    const item = await addItem(byNumistaId[8001].id, { grade: "EF", notes: "From a fair" });
    numista.add(crown, [
      issue(8001, 1971, { mintMark: "D", mintage: 52_500, comment: "Corrected year" }),
      issue(8002, 1972),
      issue(8003, 1975, { mintMark: "E" }),
    ]);

    const response = await refresh(type.id);

    expect(response.body.changes).toEqual({ added: 0, updated: 1, removed: 0, flagged: 0 });
    const updated = response.body.issues.find((i: { numistaIssueId: number }) => i.numistaIssueId === 8001);
    expect(updated).toEqual({
      ...byNumistaId[8001],
      year: 1971,
      mintMark: "D",
      mintage: 52_500,
      comment: "Corrected year",
      itemCount: 1,
    });
    expect((await api.get(`/api/items/${item.id}`)).body.item).toEqual({
      ...item,
      issue: { ...item.issue, id: byNumistaId[8001].id, year: 1971, mintMark: "D" },
    });
  });

  it("adds the Issues Numista has gained", async () => {
    const { type } = await importCrown();
    numista.add(crown, [...crownIssues, issue(8004, 1973), issue(8005, 0, { year: null, yearFrom: 1970, yearTo: 1975 })]);

    const response = await refresh(type.id);

    expect(response.body.changes).toEqual({ added: 2, updated: 0, removed: 0, flagged: 0 });
    expect(response.body.type.issueCount).toBe(5);
    expect(response.body.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ numistaIssueId: 8004, origin: "numista", dated: true, year: 1973 }),
        expect.objectContaining({ numistaIssueId: 8005, origin: "numista", dated: false, yearFrom: 1970, yearTo: 1975 }),
      ]),
    );
  });

  it("deletes an Issue Numista has dropped when it has no Items", async () => {
    const { type } = await importCrown();
    numista.add(crown, [crownIssues[0], crownIssues[2]]);

    const response = await refresh(type.id);

    expect(response.body.changes).toEqual({ added: 0, updated: 0, removed: 1, flagged: 0 });
    expect(response.body.issues.map((i: { numistaIssueId: number }) => i.numistaIssueId)).toEqual([8001, 8003]);
  });

  it("keeps and flags an Issue Numista has dropped when it has Items", async () => {
    const { type, byNumistaId } = await importCrown();
    const item = await addItem(byNumistaId[8002].id);
    numista.add(crown, [crownIssues[0], crownIssues[2]]);

    const response = await refresh(type.id);

    expect(response.body.changes).toEqual({ added: 0, updated: 0, removed: 0, flagged: 1 });
    const kept = response.body.issues.find((i: { id: string }) => i.id === byNumistaId[8002].id);
    expect(kept).toEqual({ ...byNumistaId[8002], removedFromNumistaAt: expect.any(String), itemCount: 1 });
    expect((await api.get(`/api/items/${item.id}`)).body.item).toEqual(item);

    // A second refresh keeps the flag from when it was first noticed.
    const again = await refresh(type.id);
    expect(again.body.changes).toEqual({ added: 0, updated: 0, removed: 0, flagged: 1 });
    expect(again.body.issues.find((i: { id: string }) => i.id === kept.id).removedFromNumistaAt).toBe(
      kept.removedFromNumistaAt,
    );
  });

  it("keeps a dropped Issue whose only Item is no longer Owned, since history needs it", async () => {
    const { type, byNumistaId } = await importCrown();
    const item = await addItem(byNumistaId[8002].id);
    expect((await api.put(`/api/items/${item.id}/status`, { status: "lost", date: "2026-01-10" })).status).toBe(200);
    numista.add(crown, [crownIssues[0], crownIssues[2]]);

    const response = await refresh(type.id);

    expect(response.body.changes).toEqual({ added: 0, updated: 0, removed: 0, flagged: 1 });
    expect(response.body.issues.find((i: { id: string }) => i.id === byNumistaId[8002].id)).toMatchObject({
      removedFromNumistaAt: expect.any(String),
      itemCount: 0,
    });
  });

  it("lets the collector delete a flagged Issue once its Items have gone", async () => {
    const { type, byNumistaId } = await importCrown();
    const item = await addItem(byNumistaId[8002].id);
    numista.add(crown, [crownIssues[0], crownIssues[2]]);
    await refresh(type.id);

    expect((await api.delete(`/api/issues/${byNumistaId[8002].id}`)).status).toBe(409);
    expect((await api.delete(`/api/items/${item.id}`)).status).toBe(204);
    expect((await api.delete(`/api/issues/${byNumistaId[8002].id}`)).status).toBe(204);
    // An Issue Numista still lists stays read-only.
    expect((await api.delete(`/api/issues/${byNumistaId[8001].id}`)).status).toBe(409);
  });

  it("clears the flag when Numista lists the Issue again", async () => {
    const { type, byNumistaId } = await importCrown();
    await addItem(byNumistaId[8002].id);
    numista.add(crown, [crownIssues[0], crownIssues[2]]);
    await refresh(type.id);
    numista.add(crown, crownIssues);

    const response = await refresh(type.id);

    expect(response.body.changes).toEqual({ added: 0, updated: 0, removed: 0, flagged: 0 });
    expect(response.body.issues.find((i: { id: string }) => i.id === byNumistaId[8002].id)).toMatchObject({
      removedFromNumistaAt: null,
      itemCount: 1,
    });
  });

  it("leaves hand-added Issues and their Items untouched", async () => {
    const { type } = await importCrown();
    const handIssue = await addHandIssue(type.id, { year: 1972, mintMark: "X", comment: "My own variety" });
    const item = await addItem(handIssue.id, { grade: "F" });
    // Numista drops every Issue and gains one for the same year as the hand-added one.
    numista.add(crown, [issue(8009, 1972, { mintMark: "X" })]);

    const response = await refresh(type.id);

    expect(response.body.changes).toEqual({ added: 1, updated: 0, removed: 3, flagged: 0 });
    expect(response.body.issues.find((i: { id: string }) => i.id === handIssue.id)).toEqual({ ...handIssue, itemCount: 1 });
    expect(response.body.issues.map((i: { origin: string }) => i.origin).sort()).toEqual(["hand_entered", "numista"]);
    expect((await api.get(`/api/items/${item.id}`)).body.item).toEqual(item);
  });

  it("refuses a hand-entered Type, without calling Numista", async () => {
    const created = await api.post("/api/types", { issuer: "Duchy of Exampleton", title: "Hand-made token" });

    const response = await refresh(created.body.type.id);

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/entered by hand/);
    expect(numista.calls).toEqual([]);
  });

  it("says when the Type isn't in the catalogue", async () => {
    expect((await refresh("6f1d3c1e-8a52-4c38-9c36-0d4f7c1b2a90")).status).toBe(404);
    expect((await refresh("not-a-uuid")).status).toBe(404);
    expect(numista.calls).toEqual([]);
  });

  it("leaves everything as it was when Numista fails", async () => {
    const { type, issues } = await importCrown();
    numista.add({ ...crown, title: "Changed" }, []);
    numista.failWith(new NumistaRateLimited());

    const response = await refresh(type.id);

    expect(response.status).toBe(429);
    expect((await api.get(`/api/types/${type.id}`)).body).toEqual({ type, issues });
  });

  it("leaves everything as it was when Numista's new data can't be stored", async () => {
    const { type, issues } = await importCrown();
    numista.add({ ...crown, yearFrom: null, yearTo: null }, [
      issue(8001, 1970),
      issue(8006, 0, { year: null }),
    ]);

    const response = await refresh(type.id);

    expect(response.status).toBe(422);
    expect((await api.get(`/api/types/${type.id}`)).body).toEqual({ type, issues });
  });

  it("needs the collector's Access token", async () => {
    const { type } = await importCrown();
    numista.calls.length = 0;

    expect((await api.post(`/api/types/${type.id}/refresh`, undefined, { token: null })).status).toBe(403);
    expect(numista.calls).toEqual([]);
  });
});
