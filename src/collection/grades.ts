// Grade, Finish and Item status, shared by the database schema, the API, the UI and (later) Goals' Minimum grade.
// Plain constants with no imports, so client components can use them.

/** The seven-step Grade scale, lowest first, so "at or above" is a comparison of positions. */
export const GRADES = ["G", "VG", "F", "VF", "EF", "AU", "UNC"] as const;
export type Grade = (typeof GRADES)[number];

/** How an Item was struck. Separate from its Grade. */
export const FINISHES = ["business_strike", "proof", "specimen"] as const;
export type Finish = (typeof FINISHES)[number];

export const FINISH_LABELS: Record<Finish, string> = {
  business_strike: "Business strike",
  proof: "Proof",
  specimen: "Specimen",
};

/** Whether an Item is in the collection (Owned) or has left it. Only Owned Items count as the collection. */
export const ITEM_STATUSES = ["owned", "sold", "swapped", "lost"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];
/** The statuses of an Item that has left the collection and is kept as history. */
export type LeftStatus = Exclude<ItemStatus, "owned">;
export const LEFT_STATUSES = ["sold", "swapped", "lost"] as const satisfies readonly LeftStatus[];

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  owned: "Owned",
  sold: "Sold",
  swapped: "Swapped",
  lost: "Lost",
};
