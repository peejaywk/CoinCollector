// Finding Types on Numista and importing them into the catalogue, one at a time, when the
// collector asks (ADR 0001: never in bulk). An import copies the Type's details and all its
// Issues, with Origin = Numista and Numista's ids kept. Photos stay on Numista: only their
// links and credits are stored.
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { issues, types } from "@/db/schema";
import {
  NumistaError,
  type NumistaImage,
  type NumistaIssue,
  type NumistaSearch,
  type NumistaType,
  type NumistaTypeSummary,
} from "@/numista/gateway";
import { getNumista } from "@/numista/numista";
import { log } from "@/observability/log";
import { metrics, type ImportOutcome } from "@/observability/metrics";
import { getType, type CatalogueType, type Issue } from "./catalogue";

export type NumistaSearchResult = NumistaTypeSummary & {
  /** The catalogue's Type with this N#, if it's already been imported. */
  typeId: string | null;
};

/** That N# is already in the catalogue. */
export class TypeAlreadyImported extends Error {
  readonly typeId: string;

  constructor(numistaId: number, typeId: string) {
    super(`N# ${numistaId} is already in the catalogue`);
    this.typeId = typeId;
  }
}

/** Numista's data for this Type breaks one of the catalogue's rules, so it can't be stored as it is. */
export class NumistaTypeUnusable extends Error {}

export async function searchNumista(search: NumistaSearch) {
  const results = await getNumista().searchTypes(search);
  const ids = results.types.map((t) => t.numistaId);
  const existing =
    ids.length === 0
      ? []
      : await getDb()
          .select({ id: types.id, numistaId: types.numistaId })
          .from(types)
          .where(inArray(types.numistaId, ids));
  const typeIds = new Map(existing.map((row) => [row.numistaId, row.id]));
  return {
    ...results,
    types: results.types.map((t): NumistaSearchResult => ({ ...t, typeId: typeIds.get(t.numistaId) ?? null })),
  };
}

/** Imports Numista Type `numistaId` with all its Issues, counting the outcome in the metrics. */
export async function importFromNumista(numistaId: number): Promise<{ type: CatalogueType; issues: Issue[] }> {
  try {
    const imported = await importType(numistaId);
    metrics().numistaImports.inc({ outcome: "imported" });
    log.info("Imported a Type from Numista", { numistaId, typeId: imported.type.id, issues: imported.issues.length });
    return imported;
  } catch (error) {
    const outcome = importOutcome(error);
    metrics().numistaImports.inc({ outcome });
    if (outcome !== "duplicate") log.warn("Couldn't import a Type from Numista", { numistaId, outcome, error });
    throw error;
  }
}

function importOutcome(error: unknown): ImportOutcome {
  if (error instanceof TypeAlreadyImported) return "duplicate";
  if (error instanceof NumistaTypeUnusable) return "unusable";
  if (error instanceof NumistaError) return "numista_error";
  return "error";
}

async function importType(numistaId: number): Promise<{ type: CatalogueType; issues: Issue[] }> {
  // Checked first, so a duplicate costs none of the monthly quota.
  await refuseDuplicate(numistaId);

  const numista = getNumista();
  const [numistaType, numistaIssues] = await Promise.all([numista.getType(numistaId), numista.getIssues(numistaId)]);
  const typeRow = toTypeRow(numistaType);
  const issueRows = numistaIssues.map((issue) => toIssueRow(issue, numistaType));

  let id: string;
  try {
    id = await getDb().transaction(async (tx) => {
      const [created] = await tx.insert(types).values(typeRow).returning({ id: types.id });
      if (issueRows.length > 0) await tx.insert(issues).values(issueRows.map((row) => ({ ...row, typeId: created.id })));
      return created.id;
    });
  } catch (error) {
    // Imported at the same moment by another request.
    if (isUniqueViolation(error)) await refuseDuplicate(numistaId);
    throw error;
  }
  return getType(id);
}

async function refuseDuplicate(numistaId: number) {
  const [existing] = await getDb().select({ id: types.id }).from(types).where(eq(types.numistaId, numistaId));
  if (existing) throw new TypeAlreadyImported(numistaId, existing.id);
}

function toTypeRow(t: NumistaType) {
  const yearsInOrder = t.yearFrom === null || t.yearTo === null || t.yearFrom <= t.yearTo;
  if (!yearsInOrder) {
    throw new NumistaTypeUnusable(`Numista gives N# ${t.numistaId} a year range that ends before it starts`);
  }
  return {
    origin: "numista" as const,
    numistaId: t.numistaId,
    issuer: t.issuer ?? "Unknown issuer",
    title: t.title,
    denomination: t.denomination,
    yearFrom: t.yearFrom,
    yearTo: t.yearTo,
    composition: t.composition,
    weightGrams: t.weightGrams,
    diameterMm: t.diameterMm,
    thicknessMm: t.thicknessMm,
    shape: t.shape,
    ...imageColumns("obverse", t.obverse),
    ...imageColumns("reverse", t.reverse),
    lastRefreshedAt: new Date(),
  };
}

function imageColumns<Side extends "obverse" | "reverse">(side: Side, image: NumistaImage | null) {
  return {
    [`${side}ImageUrl`]: image?.url ?? null,
    [`${side}ThumbnailUrl`]: image?.thumbnailUrl ?? null,
    [`${side}Copyright`]: image?.copyright ?? null,
    [`${side}CopyrightUrl`]: image?.copyrightUrl ?? null,
    [`${side}LicenceName`]: image?.licenceName ?? null,
    [`${side}LicenceUrl`]: image?.licenceUrl ?? null,
  } as Record<`${Side}${"ImageUrl" | "ThumbnailUrl" | "Copyright" | "CopyrightUrl" | "LicenceName" | "LicenceUrl"}`, string | null>;
}

/**
 * A dated Issue keeps its year. An undated one keeps its year range, or, when Numista gives it
 * none, the Type's, so it still fits the catalogue's rule that every Issue is dated or has a range.
 */
function toIssueRow(issue: NumistaIssue, type: NumistaType) {
  const common = {
    origin: "numista" as const,
    numistaIssueId: issue.numistaIssueId,
    mintMark: issue.mintMark,
    mintage: issue.mintage !== null && issue.mintage >= 0 ? issue.mintage : null,
    comment: issue.comment,
  };
  if (issue.year !== null) return { ...common, year: issue.year, yearFrom: null, yearTo: null };
  const yearFrom = issue.yearFrom ?? type.yearFrom ?? issue.yearTo ?? type.yearTo;
  const yearTo = issue.yearTo ?? type.yearTo ?? yearFrom;
  if (yearFrom === null || yearTo === null || yearFrom > yearTo) {
    throw new NumistaTypeUnusable(
      `Numista lists an undated Issue of N# ${type.numistaId} with no usable years, so it can't be imported yet`,
    );
  }
  return { ...common, year: null, yearFrom, yearTo };
}

function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: string }).code === "23505") return true;
  }
  return false;
}
