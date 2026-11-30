// Grade and Finish, shared by the database schema, the API, the UI and (later) Goals' Minimum grade.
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
