"use client";

import Link from "next/link";
import { useConnection } from "@/offline/connection-ui";
import { ItemDetails } from "./item-details";
import { FINISH_LABELS, itemTitle, type Item } from "./labels";

/**
 * Items as coin cards, each linking to its own page. Offline, an Item's page may not be saved on
 * the device, so each Item opens in place instead, with its details from the saved copy.
 */
export function ItemList({ items, empty }: { items: Item[]; empty: string }) {
  const { online } = useConnection();
  if (items.length === 0) return <p className="hint">{empty}</p>;
  return (
    <ul className="coin-grid">
      {items.map((item) => (
        <li key={item.id}>
          {online ? (
            <Link href={`/items/${item.id}`} className="coin-card">
              <ItemCard item={item} />
            </Link>
          ) : (
            <details className="coin-card">
              <summary>
                <ItemCard item={item} />
              </summary>
              <ItemDetails item={item} linkLocation={false} />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

function ItemCard({ item }: { item: Item }) {
  const place = item.location ? [item.location.name, item.position].filter(Boolean).join(", ") : "No Location";
  return (
    <>
      <span className="coin-card-top">
        <span className="coin" aria-hidden="true" />
        <span className="badges">
          <span className="badge grade">{item.grade}</span>
          {item.finish !== "business_strike" && <span className="badge">{FINISH_LABELS[item.finish]}</span>}
          {item.slabGrade && <span className="badge">{`${item.slabGrade.company} ${item.slabGrade.grade}`}</span>}
        </span>
      </span>
      <span>
        <span className="hint small block">{item.issue.type.issuer}</span>
        <span className="coin-card-title block">{itemTitle(item)}</span>
      </span>
      <span className="coin-card-foot">{place}</span>
    </>
  );
}
