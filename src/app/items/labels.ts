// Shared wording for the collection screens.
import type { Item } from "@/collection/items";
import { FINISH_LABELS, FINISHES, GRADES, type Finish, type Grade } from "@/collection/grades";
import { issueLabel } from "../catalogue/labels";

export type { Item, Finish, Grade };
export { FINISH_LABELS, FINISHES, GRADES };

/** "1 Florin, 1967 T". */
export function itemTitle(item: Item) {
  return `${item.issue.type.title}, ${issueLabel(item.issue)}`;
}

/** "EF · Proof · NGC PF64 · Album 2, page 4". Business strike is the norm, so it isn't mentioned. */
export function itemSummary(item: Item) {
  return [
    item.grade,
    item.finish === "business_strike" ? null : FINISH_LABELS[item.finish],
    item.slabGrade ? `${item.slabGrade.company} ${item.slabGrade.grade}` : null,
    item.location ? [item.location.name, item.position].filter(Boolean).join(", ") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function priceLabel(price: string | null, currency: string | null) {
  if (price === null) return null;
  return currency ? `${price} ${currency}` : price;
}
