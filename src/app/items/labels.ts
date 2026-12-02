// Shared wording for the collection screens.
import type { Item } from "@/collection/items";
import {
  FINISH_LABELS,
  FINISHES,
  GRADES,
  ITEM_STATUS_LABELS,
  LEFT_STATUSES,
  type Finish,
  type Grade,
  type ItemStatus,
  type LeftStatus,
} from "@/collection/grades";
import { issueLabel } from "../catalogue/labels";

export type { Item, Finish, Grade, ItemStatus, LeftStatus };
export { FINISH_LABELS, FINISHES, GRADES, ITEM_STATUS_LABELS, LEFT_STATUSES };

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

/** "Sold 2025-03-14 for 15.00 GBP", or null for an Owned Item. */
export function statusLabel(item: Item) {
  if (item.status === "owned") return null;
  const sale = item.sale ? priceLabel(item.sale.price, item.sale.currency) : null;
  return [ITEM_STATUS_LABELS[item.status], item.statusDate, sale ? `for ${sale}` : null].filter(Boolean).join(" ");
}
