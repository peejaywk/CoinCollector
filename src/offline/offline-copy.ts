// The saved copy: what the installed app keeps on the device so the collector can read their
// collection offline (ADR 0009). One response holds everything the offline screens show: the Owned
// Items with their Grade and Location, the Locations, and every Goal with its Gaps. It also holds
// the catalogue's issuers and Types (not their Issues), which the Items screen's filters offer.
import { listIssuers, listTypes, type CatalogueType, type Issuer } from "@/catalogue/catalogue";
import { listItems, type Item } from "@/collection/items";
import { getGoal, GoalNotFound, listGoals, type Gap, type Goal, type GoalIssue } from "@/goals/goals";
import { listLocations, type LocationSummary } from "@/locations/locations";

export type GoalDetail = { goal: Goal; issues: GoalIssue[]; gaps: Gap[] };

export type OfflineCopy = {
  /**
   * When the copy was taken (an ISO timestamp). It's taken before the reads, so anything changed
   * before this time is in the copy.
   */
  savedAt: string;
  /** Owned Items only, in the order GET /api/items lists them. */
  items: Item[];
  locations: LocationSummary[];
  /** Every Goal as GET /api/goals/:id returns it, in the order GET /api/goals lists them. */
  goals: GoalDetail[];
  /** As GET /api/issuers lists them. */
  issuers: Issuer[];
  /** As GET /api/types lists them. */
  types: CatalogueType[];
};

export async function getOfflineCopy(): Promise<OfflineCopy> {
  const savedAt = new Date().toISOString();
  const [items, locations, goalList, issuers, types] = await Promise.all([
    listItems(),
    listLocations(),
    listGoals(),
    listIssuers(),
    listTypes(),
  ]);
  const goals: GoalDetail[] = [];
  for (const { id } of goalList) {
    try {
      goals.push(await getGoal(id));
    } catch (error) {
      // Deleted between the two reads: it's simply not in the copy.
      if (!(error instanceof GoalNotFound)) throw error;
    }
  }
  return { savedAt, items, locations, goals, issuers, types };
}
