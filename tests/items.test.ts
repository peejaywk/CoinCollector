import { describe, expect, it } from "vitest";
import { api } from "./support/api";

const MISSING_ID = "6f1d3c1e-8a52-4c38-9c36-0d4f7c1b2a90";

async function createType(fields: Record<string, unknown>) {
  const response = await api.post("/api/types", fields);
  expect(response.status).toBe(201);
  return response.body.type;
}

async function addIssue(typeId: string, fields: Record<string, unknown>) {
  const response = await api.post(`/api/types/${typeId}/issues`, fields);
  expect(response.status).toBe(201);
  return response.body.issue;
}

async function createLocation(name: string) {
  const response = await api.post("/api/locations", { name });
  expect(response.status).toBe(201);
  return response.body.location as { id: string; name: string };
}

async function addItem(issueId: string, fields: Record<string, unknown> = { grade: "VF" }) {
  const response = await api.post(`/api/issues/${issueId}/items`, fields);
  expect(response.status).toBe(201);
  return response.body.item;
}

/** A made-up catalogue: a Testland Florin with a dated and an undated Issue, and a Testland Penny. */
async function catalogue() {
  const florin = await createType({ issuer: "Republic of Testland", title: "1 Florin", denomination: "1 Florin" });
  const florin1967 = await addIssue(florin.id, { year: 1967, mintMark: "T" });
  const florinUndated = await addIssue(florin.id, { yearFrom: 1950, yearTo: 1955 });
  const penny = await createType({ issuer: "Republic of Testland", title: "1 Penny" });
  const penny1971 = await addIssue(penny.id, { year: 1971 });
  const shilling = await createType({ issuer: "Kingdom of Exampleia", title: "1 Shilling" });
  const shilling1967 = await addIssue(shilling.id, { year: 1967 });
  return { florin, florin1967, florinUndated, penny, penny1971, shilling, shilling1967 };
}

const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);

describe("Items", () => {
  describe("adding", () => {
    it("records an Item against an Issue with all its details", async () => {
      const { florin, florin1967 } = await catalogue();
      const album = await createLocation("Album 2");

      const item = await addItem(florin1967.id, {
        grade: "EF",
        finish: "proof",
        slabGrade: { company: "NGC", grade: "PF64", number: "1234567-001" },
        acquisition: { date: "2024-05-18", source: "Testland coin fair", price: 12.5, currency: "gbp" },
        locationId: album.id,
        position: "page 4, slot 12",
        notes: "Light toning on the reverse",
      });

      expect(item).toEqual({
        id: expect.any(String),
        issue: {
          id: florin1967.id,
          dated: true,
          year: 1967,
          yearFrom: null,
          yearTo: null,
          mintMark: "T",
          type: { id: florin.id, issuer: "Republic of Testland", title: "1 Florin", denomination: "1 Florin" },
        },
        status: "owned",
        statusDate: null,
        sale: null,
        grade: "EF",
        finish: "proof",
        slabGrade: { company: "NGC", grade: "PF64", number: "1234567-001" },
        acquisition: { date: "2024-05-18", source: "Testland coin fair", price: "12.50", currency: "GBP" },
        location: { id: album.id, name: "Album 2" },
        position: "page 4, slot 12",
        notes: "Light toning on the reverse",
      });

      const read = await api.get(`/api/items/${item.id}`);
      expect(read.status).toBe(200);
      expect(read.body.item).toEqual(item);
    });

    it("needs only a Grade, and is a Business strike unless told otherwise", async () => {
      const { florin1967 } = await catalogue();

      const item = await addItem(florin1967.id, { grade: "G" });

      expect(item).toMatchObject({
        grade: "G",
        finish: "business_strike",
        slabGrade: null,
        acquisition: { date: null, source: null, price: null, currency: null },
        location: null,
        position: null,
        notes: null,
      });
    });

    it("records several Items of the same Issue as separate Items", async () => {
      const { florin1967 } = await catalogue();

      const first = await addItem(florin1967.id, { grade: "VF" });
      const second = await addItem(florin1967.id, { grade: "VF" });

      expect(first.id).not.toBe(second.id);
      const listed = await api.get("/api/items");
      expect(ids(listed.body.items).sort()).toEqual([first.id, second.id].sort());
    });

    it("accepts every Grade on the scale and every Finish", async () => {
      const { florin1967 } = await catalogue();

      for (const grade of ["G", "VG", "F", "VF", "EF", "AU", "UNC"]) {
        expect((await addItem(florin1967.id, { grade })).grade).toBe(grade);
      }
      for (const finish of ["business_strike", "proof", "specimen"]) {
        expect((await addItem(florin1967.id, { grade: "UNC", finish })).finish).toBe(finish);
      }
    });

    it.each([
      ["no Grade", {}],
      ["a Grade off the scale", { grade: "XF" }],
      ["a Proof given as a Grade", { grade: "Proof" }],
      ["an unknown Finish", { grade: "VF", finish: "matte" }],
      ["a Slab grade with no company", { grade: "VF", slabGrade: { grade: "MS63" } }],
      ["a Slab grade with no grade", { grade: "VF", slabGrade: { company: "PCGS", number: "1" } }],
      ["a negative price", { grade: "VF", acquisition: { price: -1 } }],
      ["a price with fractions of a penny", { grade: "VF", acquisition: { price: "1.005" } }],
      ["a currency that isn't a code", { grade: "VF", acquisition: { currency: "pounds" } }],
      ["an Acquisition date that isn't a date", { grade: "VF", acquisition: { date: "18/05/2024" } }],
      ["a Location that doesn't exist", { grade: "VF", locationId: MISSING_ID }],
      ["a Position with no Location", { grade: "VF", position: "page 4" }],
    ])("rejects an Item with %s", async (_, fields) => {
      const { florin1967 } = await catalogue();

      const response = await api.post(`/api/issues/${florin1967.id}/items`, fields);

      expect(response.status).toBe(400);
      expect(response.body.error).toEqual(expect.any(String));
      expect((await api.get("/api/items")).body.items).toEqual([]);
    });

    it("rejects a body that isn't JSON", async () => {
      const { florin1967 } = await catalogue();
      expect((await api.raw("POST", `/api/issues/${florin1967.id}/items`, "{not json")).status).toBe(400);
    });

    it("returns 404 when adding an Item to an Issue that doesn't exist", async () => {
      expect((await api.post(`/api/issues/${MISSING_ID}/items`, { grade: "VF" })).status).toBe(404);
      expect((await api.post("/api/issues/not-an-id/items", { grade: "VF" })).status).toBe(404);
    });
  });

  describe("Slab grade and Acquisition", () => {
    it("records a Slab grade without a slab number", async () => {
      const { florin1967 } = await catalogue();

      const item = await addItem(florin1967.id, { grade: "AU", slabGrade: { company: "PCGS", grade: "AU55" } });

      expect(item.slabGrade).toEqual({ company: "PCGS", grade: "AU55", number: null });
    });

    it("keeps any part of an Acquisition on its own", async () => {
      const { florin1967 } = await catalogue();

      const sourceOnly = await addItem(florin1967.id, { grade: "F", acquisition: { source: "Change from a shop" } });
      const priceOnly = await addItem(florin1967.id, { grade: "F", acquisition: { price: "3", currency: "EUR" } });
      const dateOnly = await addItem(florin1967.id, { grade: "F", acquisition: { date: "2023-01-02" } });

      expect(sourceOnly.acquisition).toEqual({ date: null, source: "Change from a shop", price: null, currency: null });
      expect(priceOnly.acquisition).toEqual({ date: null, source: null, price: "3.00", currency: "EUR" });
      expect(dateOnly.acquisition).toEqual({ date: "2023-01-02", source: null, price: null, currency: null });
    });

    it("keeps each price in its own currency", async () => {
      const { florin1967 } = await catalogue();

      const pounds = await addItem(florin1967.id, { grade: "F", acquisition: { price: 10, currency: "GBP" } });
      const yen = await addItem(florin1967.id, { grade: "F", acquisition: { price: 1500, currency: "JPY" } });

      expect(pounds.acquisition).toMatchObject({ price: "10.00", currency: "GBP" });
      expect(yen.acquisition).toMatchObject({ price: "1500.00", currency: "JPY" });
    });
  });

  describe("editing", () => {
    it("changes only the fields it's given", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id, {
        grade: "VF",
        acquisition: { source: "eBay", price: 4 },
        notes: "Scratch on obverse",
      });

      const response = await api.patch(`/api/items/${item.id}`, { grade: "EF" });

      expect(response.status).toBe(200);
      expect(response.body.item).toEqual({ ...item, grade: "EF" });
      expect((await api.get(`/api/items/${item.id}`)).body.item).toEqual({ ...item, grade: "EF" });
    });

    it("adds, replaces and removes a Slab grade and an Acquisition", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id, { grade: "UNC" });

      const slabbed = await api.patch(`/api/items/${item.id}`, {
        slabGrade: { company: "NGC", grade: "MS65", number: "42" },
        acquisition: { date: "2024-02-29", price: "20.00", currency: "USD" },
      });
      expect(slabbed.body.item.slabGrade).toEqual({ company: "NGC", grade: "MS65", number: "42" });
      expect(slabbed.body.item.acquisition).toEqual({ date: "2024-02-29", source: null, price: "20.00", currency: "USD" });

      const cleared = await api.patch(`/api/items/${item.id}`, { slabGrade: null, acquisition: null, notes: "" });
      expect(cleared.body.item).toMatchObject({
        slabGrade: null,
        acquisition: { date: null, source: null, price: null, currency: null },
        notes: null,
      });
    });

    it("moves an Item to another Issue, even of another Type", async () => {
      const { florin, florin1967, florinUndated, penny, penny1971 } = await catalogue();
      const item = await addItem(florin1967.id, { grade: "F" });

      const sameType = await api.patch(`/api/items/${item.id}`, { issueId: florinUndated.id });
      expect(sameType.status).toBe(200);
      expect(sameType.body.item.issue).toMatchObject({ id: florinUndated.id, dated: false, yearFrom: 1950 });

      const otherType = await api.patch(`/api/items/${item.id}`, { issueId: penny1971.id });
      expect(otherType.body.item.issue).toMatchObject({ id: penny1971.id, type: { id: penny.id } });
      expect(otherType.body.item.grade).toBe("F");

      expect((await api.get(`/api/types/${florin.id}`)).body.type.itemCount).toBe(0);
      expect((await api.get(`/api/types/${penny.id}`)).body.type.itemCount).toBe(1);
    });

    it("rejects a move to an Issue that doesn't exist and keeps the Item where it was", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);

      expect((await api.patch(`/api/items/${item.id}`, { issueId: MISSING_ID })).status).toBe(400);
      expect((await api.patch(`/api/items/${item.id}`, { issueId: "not-an-id" })).status).toBe(400);
      expect((await api.get(`/api/items/${item.id}`)).body.item.issue.id).toBe(florin1967.id);
    });

    it("rejects an invalid Grade and keeps the Item as it was", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id, { grade: "VF" });

      expect((await api.patch(`/api/items/${item.id}`, { grade: "MS63" })).status).toBe(400);
      expect((await api.patch(`/api/items/${item.id}`, { grade: null })).status).toBe(400);
      expect((await api.get(`/api/items/${item.id}`)).body.item.grade).toBe("VF");
    });

    it("returns 404 for an Item that doesn't exist", async () => {
      expect((await api.get(`/api/items/${MISSING_ID}`)).status).toBe(404);
      expect((await api.get("/api/items/not-an-id")).status).toBe(404);
      expect((await api.patch(`/api/items/${MISSING_ID}`, { grade: "F" })).status).toBe(404);
      expect((await api.patch("/api/items/not-an-id", { grade: "F" })).status).toBe(404);
    });
  });

  describe("deleting", () => {
    it("deletes an Item and leaves the other Items of its Issue alone", async () => {
      const { florin1967 } = await catalogue();
      const mistake = await addItem(florin1967.id);
      const keep = await addItem(florin1967.id);

      expect((await api.delete(`/api/items/${mistake.id}`)).status).toBe(204);

      expect((await api.get(`/api/items/${mistake.id}`)).status).toBe(404);
      expect(ids((await api.get("/api/items")).body.items)).toEqual([keep.id]);
      expect((await api.get(`/api/issues/${florin1967.id}`)).body.issue.itemCount).toBe(1);
    });

    it("returns 404 for an Item that doesn't exist", async () => {
      expect((await api.delete(`/api/items/${MISSING_ID}`)).status).toBe(404);
      expect((await api.delete("/api/items/not-an-id")).status).toBe(404);
    });
  });

  describe("Location and Position", () => {
    it("gives an Item a Location and Position, moves it, and lists each Location's Items", async () => {
      const { florin1967, penny1971 } = await catalogue();
      const album = await createLocation("Album 2");
      const tray = await createLocation("Coin tray A");
      const florin = await addItem(florin1967.id, { grade: "VF", locationId: album.id, position: "page 4, slot 12" });
      const penny = await addItem(penny1971.id, { grade: "F", locationId: album.id });
      await addItem(penny1971.id, { grade: "F" });

      const inAlbum = await api.get(`/api/locations/${album.id}`);
      expect(inAlbum.status).toBe(200);
      expect(inAlbum.body.location).toEqual({ id: album.id, name: "Album 2", itemCount: 2 });
      expect(ids(inAlbum.body.items)).toEqual([florin.id, penny.id]);

      const moved = await api.patch(`/api/items/${florin.id}`, { locationId: tray.id, position: "row 1" });
      expect(moved.body.item).toMatchObject({ location: { id: tray.id, name: "Coin tray A" }, position: "row 1" });

      expect(ids((await api.get(`/api/locations/${album.id}`)).body.items)).toEqual([penny.id]);
      expect(ids((await api.get(`/api/locations/${tray.id}`)).body.items)).toEqual([florin.id]);
      expect((await api.get("/api/locations")).body.locations).toEqual([
        { id: album.id, name: "Album 2", itemCount: 1 },
        { id: tray.id, name: "Coin tray A", itemCount: 1 },
      ]);
    });

    it("keeps the Position when only the Location changes, and clears it with the Location", async () => {
      const { florin1967 } = await catalogue();
      const album = await createLocation("Album 2");
      const tray = await createLocation("Coin tray A");
      const item = await addItem(florin1967.id, { grade: "VF", locationId: album.id, position: "slot 3" });

      const moved = await api.patch(`/api/items/${item.id}`, { locationId: tray.id });
      expect(moved.body.item).toMatchObject({ location: { id: tray.id }, position: "slot 3" });

      const removed = await api.patch(`/api/items/${item.id}`, { locationId: null });
      expect(removed.body.item).toMatchObject({ location: null, position: null });
    });

    it("rejects a Position for an Item with no Location, and a Location that doesn't exist", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);

      expect((await api.patch(`/api/items/${item.id}`, { position: "slot 3" })).status).toBe(400);
      expect((await api.patch(`/api/items/${item.id}`, { locationId: MISSING_ID })).status).toBe(400);
      expect((await api.get(`/api/items/${item.id}`)).body.item).toMatchObject({ location: null, position: null });
    });

    it("returns 404 for a Location that doesn't exist", async () => {
      expect((await api.get(`/api/locations/${MISSING_ID}`)).status).toBe(404);
      expect((await api.get("/api/locations/not-an-id")).status).toBe(404);
    });
  });

  describe("listing and filtering", () => {
    async function collection() {
      const cat = await catalogue();
      const album = await createLocation("Album 2");
      const tray = await createLocation("Coin tray A");
      const items = {
        florin1967Ef: await addItem(cat.florin1967.id, { grade: "EF", locationId: album.id }),
        florin1967F: await addItem(cat.florin1967.id, { grade: "F", locationId: tray.id }),
        florinUndated: await addItem(cat.florinUndated.id, { grade: "VF", locationId: album.id }),
        penny: await addItem(cat.penny1971.id, { grade: "EF" }),
        shilling: await addItem(cat.shilling1967.id, { grade: "UNC", locationId: tray.id }),
      };
      return { ...cat, album, tray, items };
    }

    it("lists every Item by issuer, Type and Issue, then best Grade first", async () => {
      const { items } = await collection();

      const response = await api.get("/api/items");

      expect(response.status).toBe(200);
      expect(ids(response.body.items)).toEqual([
        items.shilling.id, // Kingdom of Exampleia
        items.florinUndated.id, // Testland 1 Florin, 1950–1955
        items.florin1967Ef.id, // Testland 1 Florin, 1967, EF before F
        items.florin1967F.id,
        items.penny.id, // Testland 1 Penny
      ]);
    });

    it("filters by Type", async () => {
      const { florin, items } = await collection();
      const response = await api.get(`/api/items?typeId=${florin.id}`);
      expect(ids(response.body.items)).toEqual([items.florinUndated.id, items.florin1967Ef.id, items.florin1967F.id]);
    });

    it("filters by issuer", async () => {
      const { items } = await collection();
      const response = await api.get(`/api/items?issuer=${encodeURIComponent("Kingdom of Exampleia")}`);
      expect(ids(response.body.items)).toEqual([items.shilling.id]);
    });

    it("filters by year, including undated Issues struck in that year", async () => {
      const { items } = await collection();

      expect(ids((await api.get("/api/items?year=1967")).body.items)).toEqual([
        items.shilling.id,
        items.florin1967Ef.id,
        items.florin1967F.id,
      ]);
      expect(ids((await api.get("/api/items?year=1953")).body.items)).toEqual([items.florinUndated.id]);
      expect((await api.get("/api/items?year=1999")).body.items).toEqual([]);
    });

    it("filters by Grade", async () => {
      const { items } = await collection();
      expect(ids((await api.get("/api/items?grade=EF")).body.items)).toEqual([items.florin1967Ef.id, items.penny.id]);
    });

    it("filters by Location", async () => {
      const { tray, items } = await collection();
      const response = await api.get(`/api/items?locationId=${tray.id}`);
      expect(ids(response.body.items)).toEqual([items.shilling.id, items.florin1967F.id]);
    });

    it("combines filters and ignores blank ones", async () => {
      const { album, items } = await collection();
      const issuer = encodeURIComponent("Republic of Testland");

      const response = await api.get(`/api/items?issuer=${issuer}&grade=EF&locationId=${album.id}&year=&typeId=`);

      expect(ids(response.body.items)).toEqual([items.florin1967Ef.id]);
    });

    it.each([
      ["a Grade off the scale", "grade=XF"],
      ["a year that isn't a whole number", "year=19x7"],
      ["a Type id that isn't an id", "typeId=florin"],
      ["a Location id that isn't an id", "locationId=album"],
    ])("rejects %s", async (_, query) => {
      const response = await api.get(`/api/items?${query}`);
      expect(response.status).toBe(400);
      expect(response.body.error).toEqual(expect.any(String));
    });
  });

  describe("counts on Types and Issues", () => {
    it("shows how many Items each Type and Issue has", async () => {
      const { florin, florin1967, florinUndated, penny } = await catalogue();
      await addItem(florin1967.id);
      await addItem(florin1967.id);
      await addItem(florinUndated.id);

      const types = (await api.get("/api/types")).body.types;
      expect(types.find((t: { id: string }) => t.id === florin.id).itemCount).toBe(3);
      expect(types.find((t: { id: string }) => t.id === penny.id).itemCount).toBe(0);

      const read = await api.get(`/api/types/${florin.id}`);
      expect(read.body.type.itemCount).toBe(3);
      expect(read.body.issues.map((i: { id: string; itemCount: number }) => [i.id, i.itemCount])).toEqual([
        [florinUndated.id, 1],
        [florin1967.id, 2],
      ]);

      const issue = await api.get(`/api/issues/${florin1967.id}`);
      expect(issue.body.issue.itemCount).toBe(2);
      expect(issue.body.type.itemCount).toBe(3);
    });
  });

  describe("protecting Items from deletes", () => {
    it("refuses to delete an Issue that has Items", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);

      const response = await api.delete(`/api/issues/${florin1967.id}`);

      expect(response.status).toBe(409);
      expect(response.body.error).toContain("1 Item");
      expect((await api.get(`/api/issues/${florin1967.id}`)).status).toBe(200);
      expect((await api.get(`/api/items/${item.id}`)).status).toBe(200);
    });

    it("refuses to delete a Type when any of its Issues has Items", async () => {
      const { florin, florin1967, florinUndated } = await catalogue();
      await addItem(florinUndated.id);
      await addItem(florinUndated.id);

      const response = await api.delete(`/api/types/${florin.id}`);

      expect(response.status).toBe(409);
      expect(response.body.error).toContain("2 Items");
      expect((await api.get(`/api/types/${florin.id}`)).body.issues).toHaveLength(2);
      expect((await api.get(`/api/issues/${florin1967.id}`)).status).toBe(200);
    });

    it("deletes the Issue or Type once its Items are moved away", async () => {
      const { florin, florin1967, penny1971 } = await catalogue();
      const item = await addItem(florin1967.id);
      await api.patch(`/api/items/${item.id}`, { issueId: penny1971.id });

      expect((await api.delete(`/api/issues/${florin1967.id}`)).status).toBe(204);
      expect((await api.delete(`/api/types/${florin.id}`)).status).toBe(204);
      expect((await api.get(`/api/items/${item.id}`)).body.item.issue.id).toBe(penny1971.id);
    });

    it("refuses to delete a Location that holds Items, asking for them to be moved first", async () => {
      const { florin1967 } = await catalogue();
      const album = await createLocation("Album 2");
      const tray = await createLocation("Coin tray A");
      const items = [
        await addItem(florin1967.id, { grade: "F", locationId: album.id }),
        await addItem(florin1967.id, { grade: "F", locationId: album.id }),
      ];

      const refused = await api.delete(`/api/locations/${album.id}`);
      expect(refused.status).toBe(409);
      expect(refused.body.error).toContain("2 Items");
      expect(refused.body.error).toContain("Move them");
      expect(ids((await api.get(`/api/locations/${album.id}`)).body.items)).toEqual(ids(items));

      for (const item of items) await api.patch(`/api/items/${item.id}`, { locationId: tray.id });

      expect((await api.delete(`/api/locations/${album.id}`)).status).toBe(204);
      expect((await api.get(`/api/locations/${album.id}`)).status).toBe(404);
      expect(ids((await api.get(`/api/locations/${tray.id}`)).body.items)).toEqual(ids(items));
    });
  });
});
