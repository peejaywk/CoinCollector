// Linking a hand-entered Type to Numista, through the API. The collector enters a made-up Type
// by hand, with Issues and Items, and the in-memory fake of Numista is loaded with a made-up
// Numista Type for it to be Linked to. No real Numista data, and no calls to Numista.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NumistaUnavailable, type NumistaIssue, type NumistaType } from "@/numista/gateway";
import { setNumista } from "@/numista/numista";
import { api } from "./support/api";
import { FakeNumista } from "./support/fake-numista";

const shilling: NumistaType = {
  numistaId: 920001,
  title: "1 Shilling - Queen Placeholder",
  issuer: "Kingdom of Sampleland",
  denomination: "1 Shilling",
  yearFrom: 1960,
  yearTo: 1966,
  composition: "Cupronickel",
  weightGrams: 5.65,
  diameterMm: 23.6,
  thicknessMm: 1.7,
  shape: "Round",
  obverse: {
    url: "https://en.numista.com/catalogue/photos/sampleland/shilling-obverse.jpg",
    thumbnailUrl: "https://en.numista.com/catalogue/photos/sampleland/shilling-obverse-180.jpg",
    copyright: "Sample Photographer",
    copyrightUrl: null,
    licenceName: null,
    licenceUrl: null,
  },
  reverse: null,
};

function issue(numistaIssueId: number, year: number | null, fields: Partial<NumistaIssue> = {}): NumistaIssue {
  return { numistaIssueId, year, yearFrom: null, yearTo: null, mintMark: null, mintage: null, comment: null, ...fields };
}

const shillingIssues = [
  issue(9001, 1960, { mintage: 120_000 }),
  issue(9002, 1962, { mintMark: "H", mintage: 80_000, comment: "Heaton" }),
  issue(9003, 1966),
  issue(9004, null, { yearFrom: 1963, yearTo: 1965, comment: "Pattern" }),
];

let numista: FakeNumista;

beforeEach(() => {
  numista = new FakeNumista().add(shilling, shillingIssues);
  setNumista(numista);
});

afterEach(() => {
  setNumista(undefined);
});

/** The collector's hand-entered Shilling, before Numista catalogued it. */
async function handEnteredShilling(fields: Record<string, unknown> = {}) {
  const response = await api.post("/api/types", {
    issuer: "Sampleland",
    title: "Shilling (my entry)",
    yearFrom: 1960,
    yearTo: 1970,
    notes: "Bought most of these at the autumn fair",
    ...fields,
  });
  expect(response.status).toBe(201);
  return response.body.type;
}

async function addHandIssue(typeId: string, fields: Record<string, unknown>) {
  const response = await api.post(`/api/types/${typeId}/issues`, fields);
  expect(response.status).toBe(201);
  return response.body.issue;
}

async function addItem(issueId: string, fields: Record<string, unknown> = { grade: "VF" }) {
  const response = await api.post(`/api/issues/${issueId}/items`, fields);
  expect(response.status).toBe(201);
  return response.body.item;
}

async function link(typeId: string, numistaId: number = shilling.numistaId) {
  return api.post(`/api/types/${typeId}/link`, { numistaId });
}

async function itemIssueId(itemId: string) {
  const response = await api.get(`/api/items/${itemId}`);
  expect(response.status).toBe(200);
  return response.body.item.issue.id;
}

const byId = (issues: Array<{ id: string }>, id: string) => issues.find((i) => i.id === id);

describe("Linking a hand-entered Type to Numista", () => {
  describe("a full match", () => {
    it("makes the Type a Numista Type, with Numista's details and the collector's notes", async () => {
      const type = await handEnteredShilling();

      const response = await link(type.id);

      expect(response.status).toBe(200);
      expect(response.body.type).toMatchObject({
        id: type.id,
        origin: "numista",
        numistaId: 920001,
        issuer: "Kingdom of Sampleland",
        title: "1 Shilling - Queen Placeholder",
        denomination: "1 Shilling",
        yearFrom: 1960,
        yearTo: 1966,
        composition: "Cupronickel",
        notes: "Bought most of these at the autumn fair",
        lastRefreshedAt: expect.any(String),
      });
      expect(response.body.type.images.obverse.url).toBe(shilling.obverse!.url);
      const read = await api.get(`/api/types/${type.id}`);
      expect(read.body.type.origin).toBe("numista");
      // Now it's from Numista, its details are read-only.
      expect((await api.patch(`/api/types/${type.id}`, { title: "Changed" })).status).toBe(409);
    });

    it("matches every Issue by year or undated range plus mint mark, and keeps their Items attached", async () => {
      const type = await handEnteredShilling();
      const own1960 = await addHandIssue(type.id, { year: 1960 });
      // Mint marks match ignoring case and spaces.
      const own1962 = await addHandIssue(type.id, { year: 1962, mintMark: " h", comment: "My note" });
      const own1966 = await addHandIssue(type.id, { year: 1966 });
      const ownUndated = await addHandIssue(type.id, { yearFrom: 1963, yearTo: 1965 });
      const item1960 = await addItem(own1960.id, { grade: "EF" });
      const item1962 = await addItem(own1962.id);
      const soldItem = await addItem(own1962.id);
      expect((await api.put(`/api/items/${soldItem.id}/status`, { status: "sold", date: "2026-05-01" })).status).toBe(
        200,
      );
      const itemUndated = await addItem(ownUndated.id);

      const response = await link(type.id);

      expect(response.status).toBe(200);
      expect(response.body.changes).toEqual({ matched: 4, added: 0, unmatched: 0 });
      expect(response.body.unmatched).toEqual([]);
      expect(response.body.issues).toHaveLength(4);
      // Each of the collector's Issues became Numista's, in place.
      expect(byId(response.body.issues, own1960.id)).toMatchObject({
        origin: "numista",
        numistaIssueId: 9001,
        year: 1960,
        mintage: 120_000,
        unmatchedOnLinkAt: null,
        itemCount: 1,
      });
      expect(byId(response.body.issues, own1962.id)).toMatchObject({
        origin: "numista",
        numistaIssueId: 9002,
        mintMark: "H",
        comment: "Heaton",
        itemCount: 1,
      });
      expect(byId(response.body.issues, own1966.id)).toMatchObject({ origin: "numista", numistaIssueId: 9003 });
      expect(byId(response.body.issues, ownUndated.id)).toMatchObject({
        origin: "numista",
        numistaIssueId: 9004,
        dated: false,
        yearFrom: 1963,
        yearTo: 1965,
      });
      expect(response.body.type).toMatchObject({ issueCount: 4, itemCount: 3 });

      expect(await itemIssueId(item1960.id)).toBe(own1960.id);
      expect(await itemIssueId(item1962.id)).toBe(own1962.id);
      expect(await itemIssueId(soldItem.id)).toBe(own1962.id);
      expect(await itemIssueId(itemUndated.id)).toBe(ownUndated.id);
    });

    it("leaves a Linked Type ready to refresh like an imported one", async () => {
      const type = await handEnteredShilling();
      const own1960 = await addHandIssue(type.id, { year: 1960 });
      await addItem(own1960.id);
      await link(type.id);
      numista.add(shilling, [issue(9001, 1960, { mintage: 125_000 }), ...shillingIssues.slice(1)]);

      const refreshed = await api.post(`/api/types/${type.id}/refresh`, undefined);

      expect(refreshed.status).toBe(200);
      expect(refreshed.body.changes).toEqual({ added: 0, updated: 1, removed: 0, flagged: 0 });
      expect(byId(refreshed.body.issues, own1960.id)).toMatchObject({ mintage: 125_000, itemCount: 1 });
    });
  });

  describe("a partial match", () => {
    it("adds Numista's unmatched Issues and lists the collector's unmatched ones, kept as hand-added", async () => {
      const type = await handEnteredShilling();
      const own1960 = await addHandIssue(type.id, { year: 1960 });
      // Numista has 1962 H, not a 1962 with no mint mark, and has no 1968 at all.
      const own1962 = await addHandIssue(type.id, { year: 1962 });
      const own1968 = await addHandIssue(type.id, { year: 1968, comment: "Late strike" });
      const item1960 = await addItem(own1960.id);
      const item1962 = await addItem(own1962.id);

      const response = await link(type.id);

      expect(response.status).toBe(200);
      expect(response.body.changes).toEqual({ matched: 1, added: 3, unmatched: 2 });
      expect(response.body.issues).toHaveLength(6);
      expect(byId(response.body.issues, own1960.id)).toMatchObject({ origin: "numista", numistaIssueId: 9001 });
      const added = response.body.issues.filter(
        (i: { id: string }) => ![own1960.id, own1962.id, own1968.id].includes(i.id),
      );
      expect(added.map((i: { numistaIssueId: number }) => i.numistaIssueId).sort()).toEqual([9002, 9003, 9004]);
      expect(added.every((i: { origin: string }) => i.origin === "numista")).toBe(true);

      // The collector's unmatched Issues are kept as they were, flagged and listed to resolve.
      expect(response.body.unmatched.map((i: { id: string }) => i.id).sort()).toEqual([own1962.id, own1968.id].sort());
      expect(byId(response.body.unmatched, own1968.id)).toEqual({
        ...own1968,
        unmatchedOnLinkAt: expect.any(String),
      });
      const read = await api.get(`/api/types/${type.id}`);
      expect(read.body.issues.filter((i: { unmatchedOnLinkAt: string | null }) => i.unmatchedOnLinkAt)).toHaveLength(2);

      expect(await itemIssueId(item1960.id)).toBe(own1960.id);
      expect(await itemIssueId(item1962.id)).toBe(own1962.id);
    });

    it("lets the collector merge an unmatched Issue into a Numista Issue, moving its Items", async () => {
      const type = await handEnteredShilling();
      const own1962 = await addHandIssue(type.id, { year: 1962 });
      const owned = await addItem(own1962.id);
      const lost = await addItem(own1962.id);
      expect((await api.put(`/api/items/${lost.id}/status`, { status: "lost", date: "2026-02-01" })).status).toBe(200);
      const linked = await link(type.id);
      const numista1962 = linked.body.issues.find((i: { numistaIssueId: number }) => i.numistaIssueId === 9002);

      const merged = await api.post(`/api/issues/${own1962.id}/resolve`, { action: "merge", into: numista1962.id });

      expect(merged.status).toBe(200);
      expect(merged.body).toEqual({ issue: { ...numista1962, itemCount: 1 }, movedItems: 2 });
      expect(await itemIssueId(owned.id)).toBe(numista1962.id);
      expect(await itemIssueId(lost.id)).toBe(numista1962.id);
      const read = await api.get(`/api/types/${type.id}`);
      expect(byId(read.body.issues, own1962.id)).toBeUndefined();
      expect(read.body.issues.some((i: { unmatchedOnLinkAt: string | null }) => i.unmatchedOnLinkAt)).toBe(false);
    });

    it("lets the collector keep an unmatched Issue as hand-added", async () => {
      const type = await handEnteredShilling();
      const own1968 = await addHandIssue(type.id, { year: 1968 });
      await addItem(own1968.id);
      await link(type.id);

      const kept = await api.post(`/api/issues/${own1968.id}/resolve`, { action: "keep" });

      expect(kept.status).toBe(200);
      expect(kept.body.issue).toEqual({ ...own1968, unmatchedOnLinkAt: null, itemCount: 1 });
      const read = await api.get(`/api/types/${type.id}`);
      expect(byId(read.body.issues, own1968.id)).toMatchObject({ origin: "hand_entered", unmatchedOnLinkAt: null });
      // Still the collector's own: editable, and a refresh leaves it alone.
      expect((await api.patch(`/api/issues/${own1968.id}`, { comment: "Kept" })).status).toBe(200);
      const refreshed = await api.post(`/api/types/${type.id}/refresh`, undefined);
      expect(byId(refreshed.body.issues, own1968.id)).toMatchObject({ origin: "hand_entered", comment: "Kept" });
    });

    it("leaves Issues that share a year and mint mark unmatched, rather than guess", async () => {
      const type = await handEnteredShilling();
      const first = await addHandIssue(type.id, { year: 1960, comment: "Variety A" });
      const second = await addHandIssue(type.id, { year: 1960, comment: "Variety B" });
      const own1966 = await addHandIssue(type.id, { year: 1966 });

      const response = await link(type.id);

      expect(response.body.changes).toEqual({ matched: 1, added: 3, unmatched: 2 });
      expect(byId(response.body.issues, own1966.id)).toMatchObject({ numistaIssueId: 9003 });
      expect(response.body.unmatched.map((i: { id: string }) => i.id).sort()).toEqual([first.id, second.id].sort());
    });

    it("refuses to merge into anything but a Numista Issue of the same Type", async () => {
      const type = await handEnteredShilling();
      const own1968 = await addHandIssue(type.id, { year: 1968 });
      const own1969 = await addHandIssue(type.id, { year: 1969 });
      const linked = await link(type.id);
      const numista1960 = linked.body.issues.find((i: { numistaIssueId: number }) => i.numistaIssueId === 9001);
      const other = await handEnteredShilling({ title: "Another Type" });
      const otherIssue = await addHandIssue(other.id, { year: 1960 });
      const resolve = (id: string, body: unknown) => api.post(`/api/issues/${id}/resolve`, body);

      expect((await resolve(own1968.id, { action: "merge", into: own1969.id })).status).toBe(400);
      expect((await resolve(own1968.id, { action: "merge", into: otherIssue.id })).status).toBe(400);
      expect((await resolve(own1968.id, { action: "merge", into: own1968.id })).status).toBe(400);
      expect((await resolve(own1968.id, { action: "merge", into: "not-an-id" })).status).toBe(400);
      expect((await resolve(own1968.id, { action: "merge" })).status).toBe(400);
      expect((await resolve(own1968.id, { action: "discard" })).status).toBe(400);
      // Numista's own Issues have nothing to resolve.
      expect((await resolve(numista1960.id, { action: "merge", into: numista1960.id })).status).toBe(400);
      expect((await resolve(numista1960.id, { action: "keep" })).status).toBe(409);
      expect((await resolve("00000000-0000-4000-8000-000000000000", { action: "keep" })).status).toBe(404);

      const read = await api.get(`/api/types/${type.id}`);
      expect(byId(read.body.issues, own1968.id)).toMatchObject({ unmatchedOnLinkAt: expect.any(String) });
    });
  });

  describe("no match", () => {
    it("adds all of Numista's Issues and lists every one of the collector's to resolve", async () => {
      const type = await handEnteredShilling();
      // A year Numista has, but with a mint mark Numista doesn't list, and an undated range that differs.
      const own1960D = await addHandIssue(type.id, { year: 1960, mintMark: "D" });
      const ownUndated = await addHandIssue(type.id, { yearFrom: 1960, yearTo: 1966 });
      const item = await addItem(own1960D.id);

      const response = await link(type.id);

      expect(response.status).toBe(200);
      expect(response.body.type.origin).toBe("numista");
      expect(response.body.changes).toEqual({ matched: 0, added: 4, unmatched: 2 });
      expect(response.body.issues).toHaveLength(6);
      expect(response.body.unmatched.map((i: { id: string }) => i.id).sort()).toEqual(
        [own1960D.id, ownUndated.id].sort(),
      );
      expect(response.body.unmatched.every((i: { origin: string }) => i.origin === "hand_entered")).toBe(true);
      expect(await itemIssueId(item.id)).toBe(own1960D.id);
    });

    it("links a Type with no Issues of its own, adding all of Numista's", async () => {
      const type = await handEnteredShilling();

      const response = await link(type.id);

      expect(response.body.changes).toEqual({ matched: 0, added: 4, unmatched: 0 });
      expect(response.body.type).toMatchObject({ origin: "numista", issueCount: 4 });
    });
  });

  describe("finding the N#", () => {
    it("takes an N# found by searching Numista, and search then shows it's in the catalogue", async () => {
      const type = await handEnteredShilling();
      const before = await api.get("/api/numista/types?q=shilling placeholder");
      expect(before.body.types).toEqual([expect.objectContaining({ numistaId: 920001, typeId: null })]);

      expect((await link(type.id, before.body.types[0].numistaId)).status).toBe(200);

      const after = await api.get("/api/numista/types?q=shilling placeholder");
      expect(after.body.types).toEqual([expect.objectContaining({ numistaId: 920001, typeId: type.id })]);
    });

    it("refuses an N# that isn't a positive whole number", async () => {
      const type = await handEnteredShilling();
      for (const numistaId of [0, -5, 1.5, "920001", null]) {
        expect((await api.post(`/api/types/${type.id}/link`, { numistaId })).status).toBe(400);
      }
      expect((await api.post(`/api/types/${type.id}/link`, {})).status).toBe(400);
      expect(numista.calls).toEqual([]);
    });
  });

  describe("refusals", () => {
    it("refuses an N# that's already in the catalogue, without asking Numista", async () => {
      const imported = await api.post(`/api/numista/types/${shilling.numistaId}/import`, {});
      expect(imported.status).toBe(201);
      const type = await handEnteredShilling();
      const own1960 = await addHandIssue(type.id, { year: 1960 });
      numista.calls.length = 0;

      const response = await link(type.id);

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: expect.stringContaining("920001"), typeId: imported.body.type.id });
      expect(numista.calls).toEqual([]);
      const read = await api.get(`/api/types/${type.id}`);
      expect(read.body.type).toMatchObject({ origin: "hand_entered", numistaId: null });
      expect(read.body.issues).toEqual([own1960]);
    });

    it("refuses to Link a Type a second time, or one that was imported", async () => {
      const type = await handEnteredShilling();
      await link(type.id);
      numista.add({ numistaId: 920002, title: "Another Shilling" });

      expect((await link(type.id, 920002)).status).toBe(409);
      expect((await link(type.id, shilling.numistaId)).status).toBe(409);
      const read = await api.get(`/api/types/${type.id}`);
      expect(read.body.type.numistaId).toBe(920001);
    });

    it("answers 404 for a Type that doesn't exist, or an N# Numista doesn't have", async () => {
      expect((await link("00000000-0000-4000-8000-000000000000")).status).toBe(404);
      expect((await link("not-a-type")).status).toBe(404);

      const type = await handEnteredShilling();
      const response = await link(type.id, 999999);
      expect(response.status).toBe(404);
      expect((await api.get(`/api/types/${type.id}`)).body.type.origin).toBe("hand_entered");
    });

    it("leaves the Type as it was when Numista can't be reached", async () => {
      const type = await handEnteredShilling();
      const own1960 = await addHandIssue(type.id, { year: 1960 });
      numista.failWith(new NumistaUnavailable("Numista is down"));

      expect((await link(type.id)).status).toBe(502);

      const read = await api.get(`/api/types/${type.id}`);
      expect(read.body.type).toMatchObject({ origin: "hand_entered", numistaId: null, title: "Shilling (my entry)" });
      expect(read.body.issues).toEqual([own1960]);
    });

    it("needs the collector's Cloudflare Access token", async () => {
      const type = await handEnteredShilling();
      expect((await api.post(`/api/types/${type.id}/link`, { numistaId: 920001 }, { token: null })).status).toBe(403);
      expect((await api.get(`/api/types/${type.id}`)).body.type.origin).toBe("hand_entered");
    });
  });
});
