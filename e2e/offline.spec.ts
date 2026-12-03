import { expect, request, test, type APIRequestContext, type Page } from "@playwright/test";
import { ACCESS, BASE_URL } from "./support/settings";

// The collector at a coin fair with no signal: the installed app still shows their Items,
// Locations, Goals and Gaps from the copy saved on the phone, says it's offline and how old that
// copy is, and turns off every change. Back online, the saved copy catches up by itself.

const SESSION = { name: ACCESS.cookie, value: "stand-in-session", url: BASE_URL };

/** Talks to the API as the collector, outside the browser, so it isn't affected by going offline. */
async function collectorApi(): Promise<APIRequestContext> {
  return request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { cookie: `${SESSION.name}=${SESSION.value}` } });
}

async function post(api: APIRequestContext, path: string, data: Record<string, unknown>) {
  const response = await api.post(path, { data });
  expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
  return response.json();
}

/** A made-up collection, named for the test project (and repeat) so the runs don't collide. */
async function collection(api: APIRequestContext, tag: string) {
  const album = (await post(api, "/api/locations", { name: `Album 2 (${tag})` })).location;
  const florin = (await post(api, "/api/types", { issuer: "Republic of Testland", title: `1 Florin (${tag})` })).type;
  const florin1966 = (await post(api, `/api/types/${florin.id}/issues`, { year: 1966 })).issue;
  const florin1967 = (await post(api, `/api/types/${florin.id}/issues`, { year: 1967 })).issue;
  await post(api, `/api/issues/${florin1966.id}/items`, { grade: "EF", locationId: album.id, position: "page 4, slot 12" });
  const goal = (await post(api, "/api/goals", { name: `Testland florins (${tag})` })).goal;
  await post(api, `/api/goals/${goal.id}/issues`, { typeId: florin.id });
  return { album, florin, florin1966, florin1967, goal };
}

/** Waits until the saved copy is on the device (and the service worker has kept the pages). */
async function savedAt(page: Page, newerThan?: string | null): Promise<string> {
  const line = page.locator(".saved-at");
  await expect(line).toBeVisible();
  if (newerThan) await expect(line).not.toHaveAttribute("data-saved-at", newerThan);
  return (await line.getAttribute("data-saved-at"))!;
}

test("the installed app reads the collection offline and turns off changes", async ({ page, context }, testInfo) => {
  const tag = `${testInfo.project.name}${testInfo.repeatEachIndex || ""}`;
  const api = await collectorApi();
  const { goal, florin1967 } = await collection(api, tag);
  await context.addCookies([SESSION]);

  // Online: the app saves its copy and the pages that show it.
  await page.goto("/items");
  await expect(page.getByRole("link", { name: new RegExp(`1 Florin \\(${tag}\\), 1966`) })).toBeVisible();
  const firstSave = await savedAt(page);

  await test.step("it can be installed (the manifest and icons get through Cloudflare Access)", async () => {
    const cdp = await context.newCDPSession(page);
    const manifest = await cdp.send("Page.getAppManifest");
    expect(manifest.errors).toEqual([]);
    expect(manifest.url).toBe(`${BASE_URL}/app.webmanifest`);
    expect(JSON.parse(manifest.data ?? "{}")).toMatchObject({ name: "CoinCollector", display: "standalone" });
    const installability = await cdp.send("Page.getInstallabilityErrors");
    expect(installability.installabilityErrors).toEqual([]);
    // A second DevTools session stops Chrome emulating navigator.onLine for the offline steps.
    await cdp.detach();
  });

  await context.setOffline(true);

  await test.step("Items show offline with their Grade and Location", async () => {
    await page.reload();
    const banner = page.locator(".connection-banner");
    await expect(banner).toContainText("You’re offline.");
    await expect(banner).toContainText("Showing your saved copy from");
    await expect(banner).toContainText("Changes need a connection.");
    const item = page.getByRole("listitem").filter({ hasText: `1 Florin (${tag}), 1966` });
    await expect(item).toContainText("EF");
    await expect(item).toContainText(`Album 2 (${tag}), page 4, slot 12`);
    // Offline, an Item opens in place, with its details from the saved copy.
    await item.locator("summary").click();
    await expect(item.getByText("page 4, slot 12", { exact: true })).toBeVisible();
    // The filters still work, on the saved copy.
    const grade = page.getByRole("group", { name: "Grade" });
    await grade.getByRole("button", { name: "UNC" }).click();
    await expect(page.getByText("No Items match these filters.")).toBeVisible();
    await grade.getByRole("button", { name: "EF", exact: true }).click();
    await expect(item).toBeVisible();
  });

  await test.step("Locations show offline, and can't be added, renamed or deleted", async () => {
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Locations" }).click();
    await expect(page.getByRole("heading", { name: "Locations", level: 1 })).toBeVisible();
    const album = page.getByRole("listitem").filter({ hasText: `Album 2 (${tag})` });
    await expect(album).toContainText("1 Item");
    await expect(page.getByRole("button", { name: "Add" })).toBeDisabled();
    await expect(album.getByRole("button", { name: "Rename" })).toBeDisabled();
    await expect(album.getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  await test.step("a Goal's Gaps show offline, and the Goal can't be changed", async () => {
    await page.goto(`/goals/${goal.id}`); // a full page load, served by the service worker
    await expect(page.getByRole("heading", { name: `Testland florins (${tag})` })).toBeVisible();
    await expect(page.getByText("1 of 2 filled")).toBeVisible();
    const gaps = page.locator("h2:text-is('Gaps') + ul");
    await expect(gaps.getByRole("listitem")).toHaveCount(1);
    await expect(gaps).toContainText(`1 Florin (${tag}), 1967`);
    await expect(gaps).toContainText("Missing");
    await expect(page.getByRole("button", { name: "Rename" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Delete Goal" })).toBeDisabled();
    await expect(page.getByRole("combobox")).toBeDisabled(); // the Minimum grade
    await expect(page.getByRole("button", { name: "Remove" }).first()).toBeDisabled();
    await expect(page.getByText("Adding Issues needs a connection.")).toBeVisible();
  });

  await test.step("back online, changes are allowed again and the saved copy catches up", async () => {
    // Meanwhile, the 1967 Florin turns up (recorded elsewhere).
    await post(api, `/api/issues/${florin1967.id}/items`, { grade: "VF" });
    await context.setOffline(false);
    await expect(page.locator(".connection-banner")).toBeHidden();
    await expect(page.getByRole("button", { name: "Rename" })).toBeEnabled();
    await savedAt(page, firstSave);

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".connection-banner")).toContainText("You’re offline.");
    await expect(page.getByText("No Gaps: every Issue in this Goal is filled.")).toBeVisible();
  });

  await test.step("a page that wasn't saved says so, offline", async () => {
    await page.goto("/history");
    await expect(page.getByRole("heading", { name: "Not saved for offline" })).toBeVisible();
  });

  await api.dispose();
});

test("the sections are within reach: along the bottom on a phone, at the top on a desktop", async ({ page, context }, testInfo) => {
  await context.addCookies([SESSION]);
  await page.goto("/items");
  const nav = page.getByRole("navigation", { name: "Sections" });
  await expect(nav.getByRole("link", { name: "Items" })).toHaveAttribute("aria-current", "page");
  const { top, bottom, viewportHeight, scrollWidth, viewportWidth } = await nav.evaluate((element) => ({
    ...element.getBoundingClientRect().toJSON(),
    viewportHeight: window.innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(viewportWidth); // nothing wider than the screen
  if (testInfo.project.name === "phone") {
    expect(Math.abs(bottom - viewportHeight)).toBeLessThanOrEqual(1);
    for (const link of await nav.getByRole("link").all()) {
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  } else {
    expect(top).toBeLessThan(100);
  }
});
