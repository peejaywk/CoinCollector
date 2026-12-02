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

async function changeStatus(itemId: string, change: Record<string, unknown>) {
  const response = await api.put(`/api/items/${itemId}/status`, change);
  expect(response.status).toBe(200);
  return response.body.item;
}

/** A made-up catalogue: a Testland Florin with two Issues. */
async function catalogue() {
  const florin = await createType({ issuer: "Republic of Testland", title: "1 Florin" });
  const florin1967 = await addIssue(florin.id, { year: 1967 });
  const florin1968 = await addIssue(florin.id, { year: 1968 });
  return { florin, florin1967, florin1968 };
}

const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);

describe("Item status", () => {
  describe("changing", () => {
    it("starts every new Item Owned, with no status date or sale", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      expect(item).toMatchObject({ status: "owned", statusDate: null, sale: null });
    });

    it("marks an Item Sold with a date, sale price and currency", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);

      const sold = await changeStatus(item.id, {
        status: "sold",
        date: "2025-03-14",
        sale: { price: 15, currency: "gbp" },
      });

      expect(sold).toMatchObject({
        id: item.id,
        status: "sold",
        statusDate: "2025-03-14",
        sale: { price: "15.00", currency: "GBP" },
      });
      expect((await api.get(`/api/items/${item.id}`)).body.item).toEqual(sold);
    });

    it("marks an Item Sold without a sale price", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      const sold = await changeStatus(item.id, { status: "sold", date: "2025-03-14" });
      expect(sold).toMatchObject({ status: "sold", statusDate: "2025-03-14", sale: null });
    });

    it.each(["swapped", "lost"])("marks an Item %s with a date", async (status) => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      const changed = await changeStatus(item.id, { status, date: "2025-06-01" });
      expect(changed).toMatchObject({ status, statusDate: "2025-06-01", sale: null });
    });

    it("moves a Sold Item to Swapped, dropping its sale", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      await changeStatus(item.id, { status: "sold", date: "2025-03-14", sale: { price: "9.99", currency: "EUR" } });
      const swapped = await changeStatus(item.id, { status: "swapped", date: "2025-03-15" });
      expect(swapped).toMatchObject({ status: "swapped", statusDate: "2025-03-15", sale: null });
    });

    it("reverts a status change made by mistake to Owned, keeping the Item's other details", async () => {
      const { florin1967 } = await catalogue();
      const album = await createLocation("Album 2");
      const item = await addItem(florin1967.id, {
        grade: "EF",
        acquisition: { date: "2024-05-18", price: 12.5, currency: "GBP" },
        locationId: album.id,
        position: "page 4, slot 12",
      });
      await changeStatus(item.id, { status: "sold", date: "2025-03-14", sale: { price: 15, currency: "GBP" } });

      const reverted = await changeStatus(item.id, { status: "owned" });

      expect(reverted).toEqual(item);
      expect(ids((await api.get("/api/items")).body.items)).toEqual([item.id]);
      expect((await api.get("/api/history")).body.items).toEqual([]);
    });

    it("needs a date to leave the collection", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      for (const status of ["sold", "swapped", "lost"]) {
        const response = await api.put(`/api/items/${item.id}/status`, { status });
        expect(response.status).toBe(400);
        expect(response.body.error).toBe("Say when the Item was sold, swapped or lost");
      }
      expect((await api.get(`/api/items/${item.id}`)).body.item.status).toBe("owned");
    });

    it("records a sale only for a Sold Item", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      for (const status of ["swapped", "lost", "owned"]) {
        const response = await api.put(`/api/items/${item.id}/status`, {
          status,
          ...(status === "owned" ? {} : { date: "2025-03-14" }),
          sale: { price: 5, currency: "GBP" },
        });
        expect(response.status).toBe(400);
        expect(response.body.error).toBe("Only a Sold Item can record a sale");
      }
    });

    it("rejects an Owned status with a date", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      const response = await api.put(`/api/items/${item.id}/status`, { status: "owned", date: "2025-03-14" });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe("An Owned Item has no status date");
    });

    it.each([
      [{ status: "given away", date: "2025-03-14" }, "An Item status is owned, sold, swapped or lost"],
      [{ status: "lost", date: "14/03/2025" }, "A status date must be a date such as 2025-03-14"],
      [{ status: "sold", date: "2025-03-14", sale: { price: -1 } }, "A price must be 0 or more, with at most 2 decimal places"],
      [{ status: "sold", date: "2025-03-14", sale: { currency: "pounds" } }, "A currency is a three-letter code such as GBP"],
    ])("rejects %j", async (change, message) => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      const response = await api.put(`/api/items/${item.id}/status`, change);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe(message);
    });

    it("reports a missing Item", async () => {
      expect((await api.put(`/api/items/${MISSING_ID}/status`, { status: "owned" })).status).toBe(404);
      expect((await api.put("/api/items/not-a-uuid/status", { status: "owned" })).status).toBe(404);
    });

    it("needs a Cloudflare Access identity", async () => {
      const { florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      const response = await api.put(`/api/items/${item.id}/status`, { status: "lost", date: "2025-01-01" }, { token: null });
      expect(response.status).toBe(403);
      expect((await api.get(`/api/items/${item.id}`)).body.item.status).toBe("owned");
      expect((await api.get("/api/history", { token: null })).status).toBe(403);
    });
  });

  describe("the collection", () => {
    it("lists only Owned Items, with every filter", async () => {
      const { florin, florin1967 } = await catalogue();
      const album = await createLocation("Album 2");
      const kept = await addItem(florin1967.id, { grade: "EF", locationId: album.id });
      const sold = await addItem(florin1967.id, { grade: "EF", locationId: album.id });
      await changeStatus(sold.id, { status: "sold", date: "2025-03-14" });

      expect(ids((await api.get("/api/items")).body.items)).toEqual([kept.id]);
      for (const query of [
        `typeId=${florin.id}`,
        "issuer=Republic of Testland",
        "year=1967",
        "grade=EF",
        `locationId=${album.id}`,
      ]) {
        expect(ids((await api.get(`/api/items?${query}`)).body.items)).toEqual([kept.id]);
      }
    });

    it("counts only Owned Items on Types, Issues and Locations", async () => {
      const { florin, florin1967, florin1968 } = await catalogue();
      const album = await createLocation("Album 2");
      await addItem(florin1967.id, { grade: "VF", locationId: album.id });
      const sold = await addItem(florin1967.id, { grade: "VF", locationId: album.id });
      const swapped = await addItem(florin1968.id, { grade: "F", locationId: album.id });
      const lost = await addItem(florin1968.id, { grade: "F" });
      await changeStatus(sold.id, { status: "sold", date: "2025-03-14" });
      await changeStatus(swapped.id, { status: "swapped", date: "2025-03-15" });
      await changeStatus(lost.id, { status: "lost", date: "2025-03-16" });

      const type = await api.get(`/api/types/${florin.id}`);
      expect(type.body.type.itemCount).toBe(1);
      expect(type.body.issues.map((issue: { id: string; itemCount: number }) => [issue.id, issue.itemCount])).toEqual([
        [florin1967.id, 1],
        [florin1968.id, 0],
      ]);
      expect((await api.get("/api/types")).body.types.find((t: { id: string }) => t.id === florin.id).itemCount).toBe(1);
      expect((await api.get(`/api/issues/${florin1968.id}`)).body.issue.itemCount).toBe(0);

      expect((await api.get("/api/locations")).body.locations).toEqual([{ id: album.id, name: "Album 2", itemCount: 1 }]);
      const inAlbum = await api.get(`/api/locations/${album.id}`);
      expect(inAlbum.body.location.itemCount).toBe(1);
      expect(inAlbum.body.items).toHaveLength(1);
      expect(inAlbum.body.items[0].status).toBe("owned");

      // Reverting brings an Item back into every count.
      await changeStatus(swapped.id, { status: "owned" });
      expect((await api.get(`/api/types/${florin.id}`)).body.type.itemCount).toBe(2);
      expect((await api.get(`/api/issues/${florin1968.id}`)).body.issue.itemCount).toBe(1);
      expect((await api.get(`/api/locations/${album.id}`)).body.location.itemCount).toBe(2);
    });

    it("still refuses to delete an Issue or Type whose Items are only history", async () => {
      const { florin, florin1967 } = await catalogue();
      const item = await addItem(florin1967.id);
      await changeStatus(item.id, { status: "lost", date: "2025-03-16" });

      expect((await api.delete(`/api/issues/${florin1967.id}`)).status).toBe(409);
      expect((await api.delete(`/api/types/${florin.id}`)).status).toBe(409);
      expect((await api.get(`/api/items/${item.id}`)).status).toBe(200);
    });

    it("lets a Location whose Items have all left be deleted, and they forget it", async () => {
      const { florin1967 } = await catalogue();
      const album = await createLocation("Album 2");
      const item = await addItem(florin1967.id, { locationId: album.id, position: "page 1", grade: "VF" });
      await changeStatus(item.id, { status: "sold", date: "2025-03-14" });

      expect((await api.delete(`/api/locations/${album.id}`)).status).toBe(204);
      const read = (await api.get(`/api/items/${item.id}`)).body.item;
      expect(read).toMatchObject({ status: "sold", location: null, position: null });
    });

    it("still refuses to delete a Location holding Owned Items", async () => {
      const { florin1967 } = await catalogue();
      const album = await createLocation("Album 2");
      await addItem(florin1967.id, { locationId: album.id, grade: "VF" });
      const sold = await addItem(florin1967.id, { locationId: album.id, grade: "VF" });
      await changeStatus(sold.id, { status: "sold", date: "2025-03-14" });

      const response = await api.delete(`/api/locations/${album.id}`);
      expect(response.status).toBe(409);
      expect(response.body.error).toBe("This Location holds 1 Item. Move it to another Location first");
      expect((await api.get(`/api/items/${sold.id}`)).body.item.location).toEqual({ id: album.id, name: "Album 2" });
    });
  });

  describe("history", () => {
    it("lists Items no longer Owned, most recently gone first, with their Acquisition and sale", async () => {
      const { florin1967, florin1968 } = await catalogue();
      await addItem(florin1967.id);
      const sold = await addItem(florin1967.id, {
        grade: "EF",
        acquisition: { date: "2024-05-18", source: "Testland coin fair", price: 12.5, currency: "GBP" },
      });
      const lost = await addItem(florin1968.id);
      const swapped = await addItem(florin1968.id);
      await changeStatus(sold.id, { status: "sold", date: "2025-03-14", sale: { price: 20, currency: "GBP" } });
      await changeStatus(lost.id, { status: "lost", date: "2024-11-02" });
      await changeStatus(swapped.id, { status: "swapped", date: "2025-07-30" });

      const history = await api.get("/api/history");
      expect(history.status).toBe(200);
      expect(ids(history.body.items)).toEqual([swapped.id, sold.id, lost.id]);
      expect(history.body.items[1]).toMatchObject({
        status: "sold",
        statusDate: "2025-03-14",
        acquisition: { date: "2024-05-18", source: "Testland coin fair", price: "12.50", currency: "GBP" },
        sale: { price: "20.00", currency: "GBP" },
      });
    });

    it("is empty while every Item is Owned", async () => {
      const { florin1967 } = await catalogue();
      await addItem(florin1967.id);
      expect((await api.get("/api/history")).body).toEqual({ items: [] });
    });
  });
});
