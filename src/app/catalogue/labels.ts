// Shared wording for the catalogue screens.
import type { CatalogueType, Issue, Origin } from "@/catalogue/catalogue";

export type { CatalogueType, Issue };

export function originLabel(origin: Origin) {
  return origin === "numista" ? "Numista" : "Hand-entered";
}

export function yearRange(from: number | null, to: number | null) {
  if (from === null && to === null) return null;
  if (from === to) return String(from);
  return `${from ?? "?"}–${to ?? "?"}`;
}

/** "1967 H", or "Undated (1953–1970)" for an undated Issue. */
export function issueLabel(issue: Pick<Issue, "dated" | "year" | "yearFrom" | "yearTo" | "mintMark">) {
  const date = issue.dated ? String(issue.year) : `Undated (${yearRange(issue.yearFrom, issue.yearTo)})`;
  return issue.mintMark ? `${date} ${issue.mintMark}` : date;
}

export function issuerHref(issuer: string) {
  return `/catalogue?issuer=${encodeURIComponent(issuer)}`;
}

export function countLabel(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}
