// Answers the app's read requests from the saved copy, the way the API would answer them online,
// so the offline screens are the same screens. Only what the saved copy holds can be answered:
// Owned Items, Locations, Goals with their Gaps, and the catalogue's issuers and Types (ADR 0009).
// Anything else is `null`.
import type { Item } from "@/collection/items";
import type { OfflineCopy } from "./offline-copy";

export type CopyAnswer = { status: number; body: unknown };

const notFound = (what: string): CopyAnswer => ({ status: 404, body: { error: `${what} not found` } });

export function readFromCopy(copy: OfflineCopy, path: string): CopyAnswer | null {
  const url = new URL(path, "http://saved.copy");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] !== "api") return null;
  const [, collection, id, more] = parts;
  if (more !== undefined) return null;

  switch (collection) {
    case "items":
      if (id === undefined) return { status: 200, body: { items: filterItems(copy.items, url.searchParams) } };
      return found(copy.items.find((item) => item.id === id), "Item", (item) => ({ item }));

    case "locations":
      if (id === undefined) return { status: 200, body: { locations: copy.locations } };
      return found(copy.locations.find((location) => location.id === id), "Location", (location) => ({
        location,
        items: copy.items.filter((item) => item.location?.id === location.id),
      }));

    case "goals":
      if (id === undefined) return { status: 200, body: { goals: copy.goals.map(({ goal }) => goal) } };
      return found(copy.goals.find(({ goal }) => goal.id === id), "Goal", (detail) => detail);

    case "issuers":
      return id === undefined ? { status: 200, body: { issuers: copy.issuers } } : null;

    case "types": {
      if (id !== undefined) return null; // A Type's page, with its Issues, isn't in the saved copy.
      const issuer = url.searchParams.get("issuer");
      return { status: 200, body: { types: copy.types.filter((type) => issuer === null || type.issuer === issuer) } };
    }

    default:
      return null;
  }
}

function found<T>(value: T | undefined, what: string, body: (value: T) => unknown): CopyAnswer {
  return value === undefined ? notFound(what) : { status: 200, body: body(value) };
}

/** The filters of GET /api/items: Type, issuer, year, Grade and Location. Blank ones are ignored. */
function filterItems(items: Item[], params: URLSearchParams): Item[] {
  const param = (name: string) => params.get(name)?.trim() || undefined;
  const typeId = param("typeId");
  const issuer = param("issuer");
  const grade = param("grade");
  const locationId = param("locationId");
  const year = param("year") === undefined ? undefined : Number(param("year"));
  return items.filter((item) => {
    const issue = item.issue;
    if (typeId !== undefined && issue.type.id !== typeId) return false;
    if (issuer !== undefined && issue.type.issuer !== issuer) return false;
    if (grade !== undefined && item.grade !== grade) return false;
    if (locationId !== undefined && item.location?.id !== locationId) return false;
    if (year !== undefined) {
      // A dated Issue matches its year; an undated Issue matches any year in its range.
      const matches =
        issue.year !== null
          ? issue.year === year
          : issue.yearFrom !== null && issue.yearTo !== null && issue.yearFrom <= year && year <= issue.yearTo;
      if (!matches) return false;
    }
    return true;
  });
}
