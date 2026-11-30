// The Numista gateway: the narrow slice of Numista's API the catalogue needs. Search Types, get
// one Type, get a Type's Issues. Everything behind it (HTTP, the API key, Numista's field names,
// its rate limits) belongs to the adapter in ./api.ts; tests swap in an in-memory fake.
//
// Shapes here are our own, already translated from Numista's, so callers never see its wire format.

/** A Numista photo of one side of a Type. Linked, never copied, with the credit its owner requires. */
export type NumistaImage = {
  url: string;
  thumbnailUrl: string | null;
  copyright: string | null;
  copyrightUrl: string | null;
  licenceName: string | null;
  licenceUrl: string | null;
};

/** One search result. */
export type NumistaTypeSummary = {
  numistaId: number;
  title: string;
  issuer: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  thumbnailUrl: string | null;
};

export type NumistaType = {
  numistaId: number;
  title: string;
  issuer: string | null;
  denomination: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  composition: string | null;
  weightGrams: number | null;
  diameterMm: number | null;
  thicknessMm: number | null;
  shape: string | null;
  obverse: NumistaImage | null;
  reverse: NumistaImage | null;
};

/** A dated Issue has a year (Gregorian). An undated one may have a year range instead. */
export type NumistaIssue = {
  numistaIssueId: number;
  year: number | null;
  yearFrom: number | null;
  yearTo: number | null;
  mintMark: string | null;
  mintage: number | null;
  comment: string | null;
};

/** Search by text, or by a reference in a catalogue (e.g. catalogue "KM", number "914"). */
export type NumistaSearch = ({ text: string } | { catalogue: string; number: string }) & { page?: number };

export type NumistaSearchResults = { total: number; page: number; pageSize: number; types: NumistaTypeSummary[] };

export interface NumistaGateway {
  searchTypes(search: NumistaSearch): Promise<NumistaSearchResults>;
  /** Throws NumistaTypeNotFound when Numista has no such Type. */
  getType(numistaId: number): Promise<NumistaType>;
  /** Throws NumistaTypeNotFound when Numista has no such Type. */
  getIssues(numistaId: number): Promise<NumistaIssue[]>;
}

/** Results per page of a search. */
export const SEARCH_PAGE_SIZE = 20;

// Errors. Each message is written for the collector, since the API passes it on as it is.

export class NumistaError extends Error {}

export class NumistaTypeNotFound extends NumistaError {
  constructor(numistaId: number) {
    super(`Numista has no Type N# ${numistaId}`);
  }
}

export class NumistaUnknownCatalogue extends NumistaError {
  constructor(code: string) {
    super(`Numista doesn't know a catalogue with the code “${code}”`);
  }
}

/** HTTP 429: too many requests at once, or the monthly quota is used up. */
export class NumistaRateLimited extends NumistaError {
  constructor() {
    super(
      "Numista's request limit has been reached: too many requests at once, or this month's quota is used up. Try again later.",
    );
  }
}

/** Numista is down, slow, or answered with something we can't read. */
export class NumistaUnavailable extends NumistaError {
  constructor(detail?: string) {
    super(`Numista isn't responding properly right now, so try again later.${detail ? ` (${detail})` : ""}`);
  }
}

/** No API key is configured, or Numista turned it down. */
export class NumistaNotConfigured extends NumistaError {}
