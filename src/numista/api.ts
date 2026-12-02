// The real Numista gateway: Numista's REST API v3 over HTTPS.
//
// - The API key goes in the `Numista-API-Key` header. It comes from configuration, never the repo.
// - Numista allows at most 10 requests in flight at once, so every request waits for a slot from
//   a limit shared by everything that uses this adapter.
// - Responses are checked against the parts of Numista's schema we use, then translated to the
//   gateway's own shapes. Anything unreadable counts as an outage, not a crash.
// - Every call is reported to `observe` (when given) with its outcome, for metrics and the
//   monthly quota count.
import { z } from "zod";
import type { NumistaOperation, NumistaOutcome } from "@/observability/metrics";
import {
  NumistaNotConfigured,
  NumistaRateLimited,
  NumistaTypeNotFound,
  NumistaUnavailable,
  NumistaUnknownCatalogue,
  SEARCH_PAGE_SIZE,
  type NumistaGateway,
  type NumistaImage,
  type NumistaIssue,
  type NumistaSearch,
  type NumistaSearchResults,
  type NumistaType,
} from "./gateway";

export const NUMISTA_API_URL = "https://api.numista.com/v3";
/** Numista's limit on simultaneous requests. */
export const NUMISTA_MAX_CONCURRENT = 10;

export type NumistaApiOptions = {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  maxConcurrent?: number;
  timeoutMs?: number;
  /** Told about every call once it's finished, however it went. It must not throw. */
  observe?: (call: NumistaCall) => void;
};

/** One finished call to Numista's API. */
export type NumistaCall = { operation: NumistaOperation; outcome: NumistaOutcome; seconds: number };

// --- Numista's wire format (only the fields we read) --------------------------------------------

const issuer = z.object({ code: z.string(), name: z.string() });

const searchResponse = z.object({
  count: z.int(),
  types: z.array(
    z.object({
      id: z.int(),
      title: z.string(),
      issuer: issuer.optional(),
      min_year: z.int().optional(),
      max_year: z.int().optional(),
      obverse_thumbnail: z.string().optional(),
    }),
  ),
});

const coinSide = z.object({
  picture: z.string().optional(),
  thumbnail: z.string().optional(),
  picture_copyright: z.string().optional(),
  picture_copyright_url: z.string().optional(),
  picture_license_name: z.string().optional(),
  picture_license_url: z.string().optional(),
});

const typeResponse = z.object({
  id: z.int(),
  title: z.string(),
  issuer: issuer.optional(),
  min_year: z.int().optional(),
  max_year: z.int().optional(),
  value: z.object({ text: z.string().optional() }).optional(),
  shape: z.string().optional(),
  composition: z.object({ text: z.string().optional() }).optional(),
  weight: z.number().optional(),
  size: z.number().optional(),
  thickness: z.number().optional(),
  obverse: coinSide.optional(),
  reverse: coinSide.optional(),
});

const issuesResponse = z.array(
  z.object({
    id: z.int(),
    is_dated: z.boolean().optional(),
    year: z.int().optional(),
    gregorian_year: z.int().optional(),
    min_year: z.int().optional(),
    max_year: z.int().optional(),
    mint_letter: z.string().optional(),
    mintage: z.int().optional(),
    comment: z.string().optional(),
  }),
);

const cataloguesResponse = z.object({
  catalogues: z.array(z.object({ id: z.int(), code: z.string() })),
});

// --- The adapter --------------------------------------------------------------------------------

export function numistaApi(options: NumistaApiOptions): NumistaGateway {
  const baseUrl = options.baseUrl ?? NUMISTA_API_URL;
  const doFetch = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const limit = concurrencyLimit(options.maxConcurrent ?? NUMISTA_MAX_CONCURRENT);
  let catalogueIds: Promise<Map<string, number>> | undefined;

  async function get<T>(
    operation: NumistaOperation,
    path: string,
    schema: z.ZodType<T>,
    notFound?: () => Error,
  ): Promise<T> {
    let outcome: NumistaOutcome = "bad_response";
    let started: number | undefined;
    try {
      // The slot is held until the whole body has arrived: until then the request is still in flight.
      const { status, text } = await limit(async () => {
        started = performance.now();
        try {
          const response = await doFetch(`${baseUrl}${path}`, {
            headers: { "Numista-API-Key": options.apiKey, accept: "application/json" },
            signal: AbortSignal.timeout(timeoutMs),
          });
          return { status: response.status, text: await response.text() };
        } catch (error) {
          const timedOut = (error as Error).name === "TimeoutError";
          outcome = timedOut ? "timeout" : "unreachable";
          throw new NumistaUnavailable(timedOut ? "it took too long to answer" : "it couldn't be reached");
        }
      });
      if (status === 429) {
        outcome = "rate_limited";
        throw new NumistaRateLimited();
      }
      if (status === 401 || status === 403) {
        outcome = "rejected";
        throw new NumistaNotConfigured("Numista turned down the API key. Check NUMISTA_API_KEY.");
      }
      if (status === 404 && notFound) {
        outcome = "not_found";
        throw notFound();
      }
      if (status < 200 || status > 299) throw new NumistaUnavailable(`HTTP ${status}`);
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        throw new NumistaUnavailable("its answer wasn't JSON");
      }
      const parsed = schema.safeParse(body);
      if (!parsed.success) throw new NumistaUnavailable("its answer wasn't in the expected format");
      outcome = "ok";
      return parsed.data;
    } finally {
      // Only calls that got as far as sending a request are reported.
      if (started !== undefined) options.observe?.({ operation, outcome, seconds: (performance.now() - started) / 1000 });
    }
  }

  /** Numista's reference catalogues, by upper-cased code. Fetched once, then kept. */
  function catalogues(): Promise<Map<string, number>> {
    catalogueIds ??= get("catalogues", "/catalogues", cataloguesResponse).then(
      (body) => new Map(body.catalogues.map((c) => [c.code.toUpperCase(), c.id])),
    );
    // Don't keep a failure: the next search tries again.
    catalogueIds.catch(() => (catalogueIds = undefined));
    return catalogueIds;
  }

  return {
    async searchTypes(search: NumistaSearch): Promise<NumistaSearchResults> {
      const page = search.page ?? 1;
      const params = new URLSearchParams({ lang: "en", page: String(page), count: String(SEARCH_PAGE_SIZE) });
      if ("text" in search) {
        params.set("q", search.text);
      } else {
        const id = (await catalogues()).get(search.catalogue.trim().toUpperCase());
        if (id === undefined) throw new NumistaUnknownCatalogue(search.catalogue.trim());
        params.set("catalogue", String(id));
        params.set("number", search.number);
      }
      const body = await get("search", `/types?${params}`, searchResponse);
      return {
        total: body.count,
        page,
        pageSize: SEARCH_PAGE_SIZE,
        types: body.types.map((t) => ({
          numistaId: t.id,
          title: t.title,
          issuer: t.issuer?.name ?? null,
          yearFrom: t.min_year ?? null,
          yearTo: t.max_year ?? null,
          thumbnailUrl: t.obverse_thumbnail ?? null,
        })),
      };
    },

    async getType(numistaId: number): Promise<NumistaType> {
      const t = await get("type", `/types/${numistaId}?lang=en`, typeResponse, () => new NumistaTypeNotFound(numistaId));
      return {
        numistaId: t.id,
        title: t.title,
        issuer: t.issuer?.name ?? null,
        denomination: t.value?.text ?? null,
        yearFrom: t.min_year ?? null,
        yearTo: t.max_year ?? null,
        composition: t.composition?.text ?? null,
        weightGrams: positive(t.weight),
        diameterMm: positive(t.size),
        thicknessMm: positive(t.thickness),
        shape: t.shape ?? null,
        obverse: toImage(t.obverse),
        reverse: toImage(t.reverse),
      };
    },

    async getIssues(numistaId: number): Promise<NumistaIssue[]> {
      const issues = await get(
        "issues",
        `/types/${numistaId}/issues?lang=en`,
        issuesResponse,
        () => new NumistaTypeNotFound(numistaId),
      );
      return issues.map((issue) => {
        // The year as written on a coin may be in another calendar; the Gregorian year is the one we keep.
        const year = issue.is_dated === false ? null : (issue.gregorian_year ?? issue.year ?? null);
        return {
          numistaIssueId: issue.id,
          year,
          yearFrom: year === null ? (issue.min_year ?? null) : null,
          yearTo: year === null ? (issue.max_year ?? null) : null,
          mintMark: issue.mint_letter || null,
          mintage: issue.mintage ?? null,
          comment: issue.comment || null,
        };
      });
    },
  };
}

function toImage(side: z.infer<typeof coinSide> | undefined): NumistaImage | null {
  if (!side?.picture) return null;
  return {
    url: side.picture,
    thumbnailUrl: side.thumbnail ?? null,
    copyright: side.picture_copyright ?? null,
    copyrightUrl: side.picture_copyright_url ?? null,
    licenceName: side.picture_license_name ?? null,
    licenceUrl: side.picture_license_url ?? null,
  };
}

/** Numista sometimes gives 0 for an unknown measurement. */
function positive(value: number | undefined) {
  return value !== undefined && value > 0 ? value : null;
}

/** Runs at most `max` tasks at once; the rest wait their turn, first come first served. */
export function concurrencyLimit(max: number) {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    else active++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}
