// Finding Types on Numista and importing them into the catalogue, one at a time, when the
// collector asks (ADR 0001: never in bulk). An import copies the Type's details and all its
// Issues, with Origin = Numista and Numista's ids kept. Photos stay on Numista: only their
// links and credits are stored. A refresh re-pulls an imported Type the same way, on demand.
// Linking turns a hand-entered Type into a Numista one, matching its Issues to Numista's.
import { and, count, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { issues, items, types } from "@/db/schema";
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
import { metrics, type ImportOutcome, type LinkOutcome, type RefreshOutcome } from "@/observability/metrics";
import { getType, ImportedReadOnly, TypeNotFound, type CatalogueType, type Issue } from "./catalogue";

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

/** Only a Type whose Origin is Numista can be refreshed from it. */
export class NotFromNumista extends Error {
  constructor() {
    super("This Type was entered by hand, so there's nothing on Numista to refresh it from");
  }
}

/** Only a hand-entered Type can be Linked: one from Numista already has its N#. */
export class AlreadyFromNumista extends ImportedReadOnly {
  constructor(numistaId: number | null) {
    super(`This Type is already from Numista${numistaId === null ? "" : ` (N# ${numistaId})`}, so it can't be Linked`);
  }
}

/** What Linking did to the Type's Issues. */
export type LinkChanges = {
  /** The collector's Issues matched to one of Numista's: they became that Issue, Items and all. */
  matched: number;
  /** Numista's Issues with no match among the collector's, added to the Type. */
  added: number;
  /** The collector's Issues with no match: kept as hand-added, and listed for them to resolve. */
  unmatched: number;
};

/** What a refresh did to the Type's Numista Issues. Hand-added Issues are never touched. */
export type RefreshChanges = {
  /** Issues Numista has gained since the last import or refresh. */
  added: number;
  /** Issues whose year, mint mark, mintage or comment Numista has changed. */
  updated: number;
  /** Issues Numista has dropped that had no Items, so they were deleted. */
  removed: number;
  /** Issues Numista has dropped that have Items, so they were kept and flagged. */
  flagged: number;
};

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

/**
 * Re-pulls an imported Type from Numista: its details are overwritten with Numista's, its Numista
 * Issues are updated in place (so their Items stay attached), and Issues Numista has gained are
 * added. A Numista Issue that Numista has dropped is deleted if it has no Items, and otherwise kept
 * and flagged. The collector's own notes and hand-added Issues stay as they are.
 */
export async function refreshFromNumista(typeId: string): Promise<Refreshed> {
  try {
    const refreshed = await refreshType(typeId);
    metrics().numistaRefreshes.inc({ outcome: "refreshed" });
    log.info("Refreshed a Type from Numista", { typeId, numistaId: refreshed.type.numistaId, ...refreshed.changes });
    return refreshed;
  } catch (error) {
    const outcome = refreshOutcome(error);
    metrics().numistaRefreshes.inc({ outcome });
    if (outcome !== "not_numista" && outcome !== "not_found") {
      log.warn("Couldn't refresh a Type from Numista", { typeId, outcome, error });
    }
    throw error;
  }
}

type Refreshed = { type: CatalogueType; issues: Issue[]; changes: RefreshChanges };

function refreshOutcome(error: unknown): RefreshOutcome {
  if (error instanceof NotFromNumista) return "not_numista";
  if (error instanceof TypeNotFound) return "not_found";
  if (error instanceof NumistaTypeUnusable) return "unusable";
  if (error instanceof NumistaError) return "numista_error";
  return "error";
}

async function refreshType(typeId: string): Promise<Refreshed> {
  const { type } = await getType(typeId);
  if (type.origin !== "numista" || type.numistaId === null) throw new NotFromNumista();
  const numistaId = type.numistaId;

  // Both calls finish before anything is written, so a Numista failure leaves the Type as it was.
  const numista = getNumista();
  const [numistaType, numistaIssues] = await Promise.all([numista.getType(numistaId), numista.getIssues(numistaId)]);
  const typeRow = toTypeRow(numistaType);
  const issueRows = numistaIssues.map((issue) => toIssueRow(issue, numistaType));

  let changes: RefreshChanges;
  try {
    changes = await getDb().transaction(async (tx) => {
      const [locked] = await tx.select({ id: types.id }).from(types).where(eq(types.id, typeId)).for("update");
      if (!locked) throw new TypeNotFound();
      const now = new Date();
      await tx
        .update(types)
        .set({ ...typeRow, lastRefreshedAt: now, updatedAt: now })
        .where(eq(types.id, typeId));

      // Locked, so an Item can't be added to an Issue between counting its Items and deleting it.
      const current = await tx
        .select()
        .from(issues)
        .where(and(eq(issues.typeId, typeId), eq(issues.origin, "numista")))
        .for("update");
      const byNumistaId = new Map(current.map((row) => [row.numistaIssueId, row]));
      const result: RefreshChanges = { added: 0, updated: 0, removed: 0, flagged: 0 };

      for (const row of issueRows) {
        const existing = byNumistaId.get(row.numistaIssueId);
        if (!existing) {
          await tx.insert(issues).values({ ...row, typeId });
          result.added++;
          continue;
        }
        byNumistaId.delete(row.numistaIssueId);
        const changed = (["year", "yearFrom", "yearTo", "mintMark", "mintage", "comment"] as const).some(
          (field) => existing[field] !== row[field],
        );
        if (!changed && existing.removedFromNumistaAt === null) continue;
        // Numista listing an Issue again clears its flag.
        await tx
          .update(issues)
          .set({ ...row, removedFromNumistaAt: null, updatedAt: now })
          .where(eq(issues.id, existing.id));
        if (changed) result.updated++;
      }

      // What's left is no longer on Numista.
      for (const gone of byNumistaId.values()) {
        const [{ itemTotal }] = await tx.select({ itemTotal: count() }).from(items).where(eq(items.issueId, gone.id));
        if (itemTotal === 0) {
          await tx.delete(issues).where(eq(issues.id, gone.id));
          result.removed++;
        } else {
          if (gone.removedFromNumistaAt === null) {
            await tx.update(issues).set({ removedFromNumistaAt: now, updatedAt: now }).where(eq(issues.id, gone.id));
          }
          result.flagged++;
        }
      }
      return result;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new NumistaTypeUnusable(
        `Numista now lists an Issue of N# ${numistaId} that's already in another Type, so it can't be refreshed yet`,
      );
    }
    throw error;
  }
  return { ...(await getType(typeId)), changes };
}

/**
 * Links hand-entered Type `typeId` to Numista Type `numistaId`. The Type's Origin becomes Numista
 * and its details are replaced by Numista's (the collector's notes stay). Each of its Issues is
 * matched to Numista's by year (or, for an undated Issue, year range) plus mint mark. A matched
 * Issue becomes Numista's Issue in place, so its Items stay attached. Numista's Issues with no
 * match are added. The collector's Issues with no match are kept as hand-added and flagged, to be
 * merged into a Numista Issue or kept. A year and mint mark that more than one Issue shares, on
 * either side, can't be matched with certainty, so those Issues are left unmatched too.
 */
export async function linkToNumista(typeId: string, numistaId: number): Promise<Linked> {
  try {
    const linked = await linkType(typeId, numistaId);
    metrics().numistaLinks.inc({ outcome: "linked" });
    log.info("Linked a Type to Numista", { typeId, numistaId, ...linked.changes });
    return linked;
  } catch (error) {
    const outcome = linkOutcome(error);
    metrics().numistaLinks.inc({ outcome });
    if (outcome === "numista_error" || outcome === "unusable" || outcome === "error") {
      log.warn("Couldn't link a Type to Numista", { typeId, numistaId, outcome, error });
    }
    throw error;
  }
}

type Linked = { type: CatalogueType; issues: Issue[]; changes: LinkChanges; unmatched: Issue[] };

function linkOutcome(error: unknown): LinkOutcome {
  if (error instanceof TypeAlreadyImported) return "duplicate";
  if (error instanceof AlreadyFromNumista) return "not_hand_entered";
  if (error instanceof TypeNotFound) return "not_found";
  if (error instanceof NumistaTypeUnusable) return "unusable";
  if (error instanceof NumistaError) return "numista_error";
  return "error";
}

async function linkType(typeId: string, numistaId: number): Promise<Linked> {
  // Both checked first, so a refused Link costs none of the monthly quota.
  const { type } = await getType(typeId);
  if (type.origin !== "hand_entered") throw new AlreadyFromNumista(type.numistaId);
  await refuseDuplicate(numistaId);

  // Both calls finish before anything is written, so a Numista failure leaves the Type as it was.
  const numista = getNumista();
  const [numistaType, numistaIssues] = await Promise.all([numista.getType(numistaId), numista.getIssues(numistaId)]);
  const typeRow = toTypeRow(numistaType);
  const issueRows = numistaIssues.map((issue) => toIssueRow(issue, numistaType));

  let changes: LinkChanges;
  try {
    changes = await getDb().transaction(async (tx) => {
      const [locked] = await tx
        .select({ origin: types.origin, numistaId: types.numistaId })
        .from(types)
        .where(eq(types.id, typeId))
        .for("update");
      if (!locked) throw new TypeNotFound();
      // Linked or changed by another request since the check above.
      if (locked.origin !== "hand_entered") throw new AlreadyFromNumista(locked.numistaId);
      const now = new Date();
      await tx
        .update(types)
        .set({ ...typeRow, lastRefreshedAt: now, updatedAt: now })
        .where(eq(types.id, typeId));

      const mine = await tx.select().from(issues).where(eq(issues.typeId, typeId)).for("update");
      const pairs = matchIssues(mine, issueRows);
      for (const [own, theirs] of pairs) {
        await tx
          .update(issues)
          .set({ ...theirs, unmatchedOnLinkAt: null, updatedAt: now })
          .where(eq(issues.id, own.id));
      }
      const matchedOwn = new Set([...pairs.keys()].map((own) => own.id));
      const matchedTheirs = new Set(pairs.values());
      const toAdd = issueRows.filter((row) => !matchedTheirs.has(row));
      if (toAdd.length > 0) await tx.insert(issues).values(toAdd.map((row) => ({ ...row, typeId })));
      const unmatched = mine.filter((own) => !matchedOwn.has(own.id));
      if (unmatched.length > 0) {
        await tx
          .update(issues)
          .set({ unmatchedOnLinkAt: now, updatedAt: now })
          .where(inArray(issues.id, unmatched.map((own) => own.id)));
      }
      return { matched: pairs.size, added: toAdd.length, unmatched: unmatched.length };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      // Another request imported or Linked the same N# at the same moment.
      await refuseDuplicate(numistaId);
      throw new NumistaTypeUnusable(
        `Numista lists an Issue of N# ${numistaId} that's already in another Type, so this Type can't be Linked to it yet`,
      );
    }
    throw error;
  }
  const linked = await getType(typeId);
  return { ...linked, changes, unmatched: linked.issues.filter((issue) => issue.unmatchedOnLinkAt !== null) };
}

type Dating = { year: number | null; yearFrom: number | null; yearTo: number | null; mintMark: string | null };

/**
 * Pairs the collector's Issues with Numista's that have the same year (or undated year range)
 * and mint mark. Mint marks match ignoring case and surrounding spaces, and a blank one is none.
 * Only a pairing that's one-to-one is made: if two Issues on either side share a key, none of
 * that key's Issues are paired, and the collector resolves them.
 */
function matchIssues<Own extends Dating, Theirs extends Dating>(mine: Own[], theirs: Theirs[]): Map<Own, Theirs> {
  const group = <T extends Dating>(rows: T[]) => {
    const byKey = new Map<string, T[]>();
    for (const row of rows) byKey.set(matchKey(row), [...(byKey.get(matchKey(row)) ?? []), row]);
    return byKey;
  };
  const theirsByKey = group(theirs);
  const pairs = new Map<Own, Theirs>();
  for (const [key, own] of group(mine)) {
    const candidates = theirsByKey.get(key) ?? [];
    if (own.length === 1 && candidates.length === 1) pairs.set(own[0], candidates[0]);
  }
  return pairs;
}

function matchKey({ year, yearFrom, yearTo, mintMark }: Dating): string {
  const dating = year !== null ? `${year}` : `${yearFrom}-${yearTo}`;
  return `${dating}|${(mintMark ?? "").trim().toLowerCase()}`;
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
