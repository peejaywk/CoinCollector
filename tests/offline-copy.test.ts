import { describe, expect, it } from "vitest";
import { readFromCopy } from "@/offline/read-copy";
import { api } from "./support/api";

const MISSING_ID = "6f1d3c1e-8a52-4c38-9c36-0d4f7c1b2a90";

async function post(path: string, body: Record<string, unknown>) {
  const response = await api.post(path, body);
  expect(response.status, JSON.stringify(response.body)).toBeLessThan(300);
  return response.body;
}

/**
 * A made-up collection: Testland Florins (1965, 1966, 1966 T, and one undated 1953–1956) and a
 * Penny, in two Locations, with a Goal that has Gaps of both kinds and an Item that was sold.
 */
async function collection() {
  const album = (await post("/api/locations", { name: "Album 2" })).location;
  const tray = (await post("/api/locations", { name: "Coin tray A" })).location;
  const florin = (await post("/api/types", { issuer: "Republic of Testland", title: "1 Florin" })).type;
  const penny = (await post("/api/types", { issuer: "Kingdom of Examplia", title: "1 Penny" })).type;
  const florin1965 = (await post(`/api/types/${florin.id}/issues`, { year: 1965 })).issue;
  const florin1966 = (await post(`/api/types/${florin.id}/issues`, { year: 1966 })).issue;
  const florin1966T = (await post(`/api/types/${florin.id}/issues`, { year: 1966, mintMark: "T" })).issue;
  const florinUndated = (await post(`/api/types/${florin.id}/issues`, { yearFrom: 1953, yearTo: 1956 })).issue;
  const penny1967 = (await post(`/api/types/${penny.id}/issues`, { year: 1967 })).issue;

  const ef1965 = (
    await post(`/api/issues/${florin1965.id}/items`, { grade: "EF", locationId: album.id, position: "page 4, slot 12" })
  ).item;
  const vf1966 = (await post(`/api/issues/${florin1966.id}/items`, { grade: "VF", locationId: tray.id })).item;
  const fUndated = (await post(`/api/issues/${florinUndated.id}/items`, { grade: "F" })).item;
  const unc1967 = (await post(`/api/issues/${penny1967.id}/items`, { grade: "UNC", finish: "proof" })).item;
  const sold = (await post(`/api/issues/${florin1966T.id}/items`, { grade: "AU", locationId: album.id })).item;
  expect((await api.put(`/api/items/${sold.id}/status`, { status: "sold", date: "2026-03-14" })).status).toBe(200);

  const florins = (await post("/api/goals", { name: "Testland florins", minimumGrade: "EF" })).goal;
  await post(`/api/goals/${florins.id}/issues`, { typeId: florin.id });
  const pennies = (await post("/api/goals", { name: "Examplia pennies" })).goal;
  await post(`/api/goals/${pennies.id}/issues`, { typeId: penny.id });

  return { album, tray, florin, penny, florin1966, florin1966T, ef1965, vf1966, fUndated, unc1967, sold, florins, pennies };
}

async function savedCopy() {
  const response = await api.get("/api/offline-copy");
  expect(response.status).toBe(200);
  return response.body;
}

describe("The saved copy for reading offline", () => {
  it("holds the Owned Items with their Grade and Location, and not Items that have left the collection", async () => {
    const { ef1965, vf1966, fUndated, unc1967, sold, album } = await collection();

    const { items } = await savedCopy();

    expect(items.map((item: { id: string }) => item.id).sort()).toEqual(
      [ef1965.id, vf1966.id, fUndated.id, unc1967.id].sort(),
    );
    expect(items.find((item: { id: string }) => item.id === ef1965.id)).toMatchObject({
      grade: "EF",
      location: { id: album.id, name: "Album 2" },
      position: "page 4, slot 12",
      issue: { year: 1965, type: { title: "1 Florin", issuer: "Republic of Testland" } },
    });
    expect(items.some((item: { id: string }) => item.id === sold.id)).toBe(false);
  });

  it("holds the Locations, and every Goal with its progress and its Gaps of both kinds", async () => {
    const { florins, pennies, florin1966, florin1966T } = await collection();

    const copy = await savedCopy();

    expect(copy.locations.map((location: { name: string; itemCount: number }) => [location.name, location.itemCount]))
      .toEqual([
        ["Album 2", 1],
        ["Coin tray A", 1],
      ]);
    const goals = Object.fromEntries(copy.goals.map((detail: { goal: { id: string } }) => [detail.goal.id, detail]));
    expect(goals[florins.id].goal.progress).toEqual({ filled: 1, total: 4 });
    expect(Object.fromEntries(goals[florins.id].gaps.map((gap: { issue: { id: string }; gap: string }) => [gap.issue.id, gap.gap])))
      .toMatchObject({ [florin1966.id]: "below_minimum_grade", [florin1966T.id]: "missing" });
    expect(goals[pennies.id].gaps).toEqual([]);
  });

  it("says when it was taken", async () => {
    const before = Date.now();
    const { savedAt } = await savedCopy();
    expect(new Date(savedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(new Date(savedAt).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("is empty for an empty collection", async () => {
    expect(await savedCopy()).toEqual({
      savedAt: expect.any(String),
      items: [],
      locations: [],
      goals: [],
      issuers: [],
      types: [],
    });
  });

  it("is up to date with the latest changes each time it's fetched", async () => {
    const { florins, florin1966, florin1966T, sold, vf1966 } = await collection();
    const first = await savedCopy();

    await api.put(`/api/items/${sold.id}/status`, { status: "owned" });
    await api.patch(`/api/items/${vf1966.id}`, { grade: "EF" });
    await post("/api/locations", { name: "Coin tray B" });

    const second = await savedCopy();
    expect(new Date(second.savedAt).getTime()).toBeGreaterThanOrEqual(new Date(first.savedAt).getTime());
    expect(second.items).toHaveLength(first.items.length + 1);
    expect(second.locations).toHaveLength(3);
    const goal = second.goals.find((detail: { goal: { id: string } }) => detail.goal.id === florins.id);
    const gapIds = goal.gaps.map((gap: { issue: { id: string } }) => gap.issue.id);
    expect(gapIds).not.toContain(florin1966.id);
    expect(gapIds).not.toContain(florin1966T.id);
  });

  it("isn't kept by the HTTP cache: the app saves it itself", async () => {
    const response = await api.response("/api/offline-copy");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("needs a Cloudflare Access token for the collector, like the rest of the app", async () => {
    expect((await api.get("/api/offline-copy", { token: null })).status).toBe(403);
  });
});

describe("Reading from the saved copy", () => {
  // Offline, the screens read the saved copy instead of the API. They must get the same answers.
  it("answers each offline screen's reads exactly as the API does online", async () => {
    const { album, tray, florin, florins, pennies, ef1965, sold } = await collection();
    const copy = await savedCopy();

    const paths = [
      "/api/items",
      "/api/items?grade=EF",
      `/api/items?locationId=${album.id}`,
      `/api/items?locationId=${tray.id}&grade=VF`,
      "/api/items?issuer=Republic%20of%20Testland",
      `/api/items?typeId=${florin.id}`,
      "/api/items?year=1966",
      "/api/items?year=1954", // inside the undated Issue's range
      "/api/items?year=1999",
      "/api/items?issuer=&grade=", // blank filters are ignored
      `/api/items/${ef1965.id}`,
      `/api/items/${MISSING_ID}`,
      "/api/locations",
      `/api/locations/${album.id}`,
      `/api/locations/${MISSING_ID}`,
      "/api/goals",
      `/api/goals/${florins.id}`,
      `/api/goals/${pennies.id}`,
      `/api/goals/${MISSING_ID}`,
      "/api/issuers",
      "/api/types",
      "/api/types?issuer=Kingdom%20of%20Examplia",
    ];
    for (const path of paths) {
      expect(readFromCopy(copy, path), path).toEqual(await api.get(path));
    }

    // An Item that has left the collection is only in the history, which isn't saved.
    expect(readFromCopy(copy, `/api/items/${sold.id}`)?.status).toBe(404);
  });

  it("can't answer what the saved copy doesn't hold", async () => {
    const { florin, ef1965 } = await collection();
    const copy = await savedCopy();
    for (const path of [
      "/api/history",
      `/api/types/${florin.id}`,
      `/api/items/${ef1965.id}/photos`,
      "/api/numista/types?q=florin",
      "/items",
    ]) {
      expect(readFromCopy(copy, path), path).toBeNull();
    }
  });
});
