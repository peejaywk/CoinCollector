// The real Numista adapter, tested at its own seam: `fetch` is replaced with one that answers
// with hand-written, made-up responses (./numista/responses.ts), each checked against Numista's
// published schema first. Nothing here reaches the network.
import { describe, expect, it } from "vitest";
import { numistaApi, type NumistaCall } from "@/numista/api";
import {
  NumistaNotConfigured,
  NumistaRateLimited,
  NumistaTypeNotFound,
  NumistaUnavailable,
  NumistaUnknownCatalogue,
} from "@/numista/gateway";
import {
  cataloguesSchema,
  errorSchema,
  issuesSchema,
  searchTypesSchema,
  typeSchema,
} from "./numista/openapi-contract";
import * as responses from "./numista/responses";

const API_KEY = "test-numista-key";

type Answer = { status?: number; body: unknown } | (() => Promise<Response>);

/** A fake `fetch` answering by path (without the query); it records every URL and header it's sent. */
function fakeFetch(answers: Record<string, Answer>) {
  const requests: Array<{ url: URL; headers: Headers }> = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push({ url, headers: new Headers(init?.headers) });
    const answer = answers[url.pathname];
    if (!answer) return Response.json(responses.errorBody, { status: 404 });
    if (typeof answer === "function") return answer();
    return new Response(JSON.stringify(answer.body), {
      status: answer.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetch: fetch as typeof globalThis.fetch, requests };
}

function adapter(answers: Record<string, Answer>, options: { maxConcurrent?: number; timeoutMs?: number } = {}) {
  const fake = fakeFetch(answers);
  return { numista: numistaApi({ apiKey: API_KEY, baseUrl: "https://numista.test/v3", fetch: fake.fetch, ...options }), ...fake };
}

describe("the hand-written responses", () => {
  it.each([
    ["search by text", searchTypesSchema, responses.searchByText],
    ["search by reference", searchTypesSchema, responses.searchByReference],
    ["catalogues", cataloguesSchema, responses.catalogues],
    ["a full Type", typeSchema, responses.florinType],
    ["a bare Type", typeSchema, responses.bareType],
    ["Issues", issuesSchema, responses.florinIssues],
    ["an error", errorSchema, responses.errorBody],
  ])("follow Numista's schema: %s", (_, schema, response) => {
    const result = schema.safeParse(response);
    expect(result.error?.issues).toBeUndefined();
  });

  it("would catch a response that strays from the schema", () => {
    expect(typeSchema.safeParse({ ...responses.florinType, weight: "11.3" }).success).toBe(false);
    expect(typeSchema.safeParse({ ...responses.florinType, made_up_field: 1 }).success).toBe(false);
    expect(issuesSchema.safeParse([{ year: 1950 }]).success).toBe(false);
  });
});

describe("searching", () => {
  it("searches by text with the API key, and translates the results", async () => {
    const { numista, requests } = adapter({ "/v3/types": { body: responses.searchByText } });

    const results = await numista.searchTypes({ text: "florin testa", page: 2 });

    expect(results).toEqual({
      total: 2,
      page: 2,
      pageSize: 20,
      types: [
        {
          numistaId: 900001,
          title: "1 Florin - Queen Testa I",
          issuer: "Republic of Testland",
          yearFrom: 1950,
          yearTo: 1955,
          thumbnailUrl: "https://en.numista.com/catalogue/photos/testland/made-up-1-180.jpg",
        },
        { numistaId: 900002, title: "2 Florins - Queen Testa I", issuer: null, yearFrom: null, yearTo: null, thumbnailUrl: null },
      ],
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].headers.get("Numista-API-Key")).toBe(API_KEY);
    expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({ q: "florin testa", lang: "en", page: "2", count: "20" });
  });

  it("searches by catalogue reference, looking the catalogue's code up once", async () => {
    const { numista, requests } = adapter({
      "/v3/catalogues": { body: responses.catalogues },
      "/v3/types": { body: responses.searchByReference },
    });

    const results = await numista.searchTypes({ catalogue: "km", number: "13" });
    await numista.searchTypes({ catalogue: "TST", number: "4" });

    expect(results.types.map((t) => t.numistaId)).toEqual([900002]);
    expect(requests.map((r) => r.url.pathname)).toEqual(["/v3/catalogues", "/v3/types", "/v3/types"]);
    expect(requests[1].url.searchParams.get("catalogue")).toBe("501");
    expect(requests[1].url.searchParams.get("number")).toBe("13");
    expect(requests[1].url.searchParams.has("q")).toBe(false);
    expect(requests[2].url.searchParams.get("catalogue")).toBe("502");
  });

  it("refuses a catalogue code Numista doesn't know", async () => {
    const { numista } = adapter({ "/v3/catalogues": { body: responses.catalogues } });
    await expect(numista.searchTypes({ catalogue: "XYZ", number: "1" })).rejects.toThrow(NumistaUnknownCatalogue);
  });
});

describe("getting a Type", () => {
  it("translates its details and photo credits", async () => {
    const { numista, requests } = adapter({ "/v3/types/900001": { body: responses.florinType } });

    expect(await numista.getType(900001)).toEqual({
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
        url: "https://en.numista.com/catalogue/photos/testland/made-up-1-original.jpg",
        thumbnailUrl: "https://en.numista.com/catalogue/photos/testland/made-up-1-180.jpg",
        copyright: "Example Coin Photos",
        copyrightUrl: "https://photos.example.com",
        licenceName: "CC BY-NC-SA",
        licenceUrl: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
      },
      reverse: {
        url: "https://en.numista.com/catalogue/photos/testland/made-up-2-original.jpg",
        thumbnailUrl: "https://en.numista.com/catalogue/photos/testland/made-up-2-180.jpg",
        copyright: "Example Coin Photos",
        copyrightUrl: null,
        licenceName: null,
        licenceUrl: null,
      },
    });
    expect(requests[0].headers.get("Numista-API-Key")).toBe(API_KEY);
  });

  it("leaves out what Numista doesn't give, and a zero measurement", async () => {
    const { numista } = adapter({ "/v3/types/900003": { body: responses.bareType } });

    expect(await numista.getType(900003)).toEqual({
      numistaId: 900003,
      title: "1 Shilling - King Mock II",
      issuer: null,
      denomination: null,
      yearFrom: null,
      yearTo: null,
      composition: null,
      weightGrams: null,
      diameterMm: null,
      thicknessMm: null,
      shape: null,
      obverse: null,
      reverse: null,
    });
  });

  it("reports a Type Numista doesn't have", async () => {
    const { numista } = adapter({});
    await expect(numista.getType(123)).rejects.toThrow(NumistaTypeNotFound);
    await expect(numista.getIssues(123)).rejects.toThrow(NumistaTypeNotFound);
  });
});

describe("getting a Type's Issues", () => {
  it("translates each Issue, keeping Numista's id and the Gregorian year", async () => {
    const { numista } = adapter({ "/v3/types/900001/issues": { body: responses.florinIssues } });

    expect(await numista.getIssues(900001)).toEqual([
      { numistaIssueId: 7001, year: 1950, yearFrom: null, yearTo: null, mintMark: null, mintage: 1200000, comment: null },
      { numistaIssueId: 7002, year: 1950, yearFrom: null, yearTo: null, mintMark: "T", mintage: null, comment: "Proof only" },
      { numistaIssueId: 7003, year: null, yearFrom: 1952, yearTo: 1955, mintMark: null, mintage: null, comment: "Undated" },
      { numistaIssueId: 7004, year: null, yearFrom: null, yearTo: null, mintMark: null, mintage: null, comment: null },
    ]);
  });
});

describe("when Numista can't help", () => {
  const error = { body: responses.errorBody };

  it("reports quota exhaustion or too many requests (HTTP 429)", async () => {
    const { numista } = adapter({ "/v3/types": { ...error, status: 429 } });
    await expect(numista.searchTypes({ text: "florin" })).rejects.toThrow(NumistaRateLimited);
  });

  it("reports a key Numista turns down (HTTP 401)", async () => {
    const { numista } = adapter({ "/v3/types/1": { ...error, status: 401 } });
    await expect(numista.getType(1)).rejects.toThrow(NumistaNotConfigured);
  });

  it.each([500, 502, 503])("reports an outage (HTTP %i)", async (status) => {
    const { numista } = adapter({ "/v3/types/1": { ...error, status } });
    await expect(numista.getType(1)).rejects.toThrow(NumistaUnavailable);
  });

  it("reports an outage when Numista can't be reached", async () => {
    const { numista } = adapter({ "/v3/types/1": () => Promise.reject(new TypeError("fetch failed")) });
    await expect(numista.getType(1)).rejects.toThrow(/couldn't be reached/);
  });

  it("reports an outage when Numista takes too long", async () => {
    const numista = numistaApi({
      apiKey: API_KEY,
      timeoutMs: 20,
      fetch: ((_: string, init: RequestInit) =>
        new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)))) as never,
    });
    await expect(numista.getType(1)).rejects.toThrow(/took too long/);
  });

  it("reports an outage when the answer isn't JSON or isn't in Numista's format", async () => {
    const { numista } = adapter({
      "/v3/types/1": () => Promise.resolve(new Response("<html>Maintenance</html>", { status: 200 })),
      "/v3/types/2": { body: { id: "two" } },
    });
    await expect(numista.getType(1)).rejects.toThrow(NumistaUnavailable);
    await expect(numista.getType(2)).rejects.toThrow(NumistaUnavailable);
  });

  it("tries the catalogue list again after it failed", async () => {
    let fail = true;
    const { numista } = adapter({
      "/v3/catalogues": () =>
        Promise.resolve(fail ? new Response("", { status: 503 }) : Response.json(responses.catalogues)),
      "/v3/types": { body: responses.searchByReference },
    });
    await expect(numista.searchTypes({ catalogue: "KM", number: "13" })).rejects.toThrow(NumistaUnavailable);
    fail = false;
    expect((await numista.searchTypes({ catalogue: "KM", number: "13" })).total).toBe(1);
  });
});

describe("Numista's limit of 10 simultaneous requests", () => {
  it("never has more than 10 requests in flight, and runs them all", async () => {
    let inFlight = 0;
    let most = 0;
    const numista = numistaApi({
      apiKey: API_KEY,
      fetch: (async () => {
        inFlight++;
        most = Math.max(most, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight--;
        return Response.json(responses.bareType);
      }) as never,
    });

    const all = await Promise.all(Array.from({ length: 35 }, () => numista.getType(900003)));

    expect(all).toHaveLength(35);
    expect(most).toBe(10);
    expect(inFlight).toBe(0);
  });

  it("frees a slot when a request fails", async () => {
    const numista = numistaApi({
      apiKey: API_KEY,
      maxConcurrent: 1,
      fetch: (async () => {
        throw new TypeError("fetch failed");
      }) as never,
    });
    for (let i = 0; i < 3; i++) await expect(numista.getType(1)).rejects.toThrow(NumistaUnavailable);
  });
});

describe("reporting each call, for the metrics and the monthly quota", () => {
  function observed(answers: Record<string, Answer>, options: { timeoutMs?: number } = {}) {
    const calls: NumistaCall[] = [];
    const { fetch } = fakeFetch(answers);
    const numista = numistaApi({
      apiKey: API_KEY,
      baseUrl: "https://numista.test/v3",
      fetch,
      observe: (call) => calls.push(call),
      ...options,
    });
    return { numista, calls };
  }
  const outcomes = (calls: NumistaCall[]) => calls.map(({ operation, outcome }) => `${operation} ${outcome}`);

  it("reports each call that went well, with its operation and how long it took", async () => {
    const { numista, calls } = observed({
      "/v3/catalogues": { body: responses.catalogues },
      "/v3/types": { body: responses.searchByReference },
      "/v3/types/900001": { body: responses.florinType },
      "/v3/types/900001/issues": { body: responses.florinIssues },
    });

    await numista.searchTypes({ catalogue: "KM", number: "13" });
    await numista.getType(900001);
    await numista.getIssues(900001);

    expect(outcomes(calls)).toEqual(["catalogues ok", "search ok", "type ok", "issues ok"]);
    for (const call of calls) expect(call.seconds).toBeGreaterThanOrEqual(0);
  });

  it.each([
    [429, "rate_limited"],
    [401, "rejected"],
    [403, "rejected"],
    [404, "not_found"],
    [503, "bad_response"],
  ])("reports HTTP %i as %s", async (status, outcome) => {
    const { numista, calls } = observed({ "/v3/types/1": { body: responses.errorBody, status } });
    await expect(numista.getType(1)).rejects.toThrow();
    expect(outcomes(calls)).toEqual([`type ${outcome}`]);
  });

  it("reports an answer it couldn't read as bad_response", async () => {
    const { numista, calls } = observed({
      "/v3/types/1": () => Promise.resolve(new Response("<html>Maintenance</html>", { status: 200 })),
    });
    await expect(numista.getType(1)).rejects.toThrow(NumistaUnavailable);
    expect(outcomes(calls)).toEqual(["type bad_response"]);
  });

  it("tells a call that couldn't connect from one that timed out", async () => {
    const unreachable = observed({ "/v3/types/1": () => Promise.reject(new TypeError("fetch failed")) });
    await expect(unreachable.numista.getType(1)).rejects.toThrow(NumistaUnavailable);
    expect(outcomes(unreachable.calls)).toEqual(["type unreachable"]);

    const calls: NumistaCall[] = [];
    const slow = numistaApi({
      apiKey: API_KEY,
      timeoutMs: 20,
      observe: (call) => calls.push(call),
      fetch: ((_: string, init: RequestInit) =>
        new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)))) as never,
    });
    await expect(slow.getType(1)).rejects.toThrow(/took too long/);
    expect(outcomes(calls)).toEqual(["type timeout"]);
  });
});
