"use client";

import Link from "next/link";
import { useConnection } from "@/offline/connection-ui";
import { ItemDetails } from "./item-details";
import { itemSummary, itemTitle, type Item } from "./labels";

/**
 * A list of Items, each linking to its own page. Offline, an Item's page may not be saved on the
 * device, so each Item opens in place instead, with its details from the saved copy.
 */
export function ItemList({ items, empty }: { items: Item[]; empty: string }) {
  const { online } = useConnection();
  if (items.length === 0) return <p className="hint">{empty}</p>;
  return (
    <ul className="list">
      {items.map((item) => {
        const label = (
          <>
            <span className="block">{itemTitle(item)}</span>
            <span className="hint small block">
              {item.issue.type.issuer} · {itemSummary(item)}
            </span>
          </>
        );
        return (
          <li key={item.id}>
            {online ? (
              <Link href={`/items/${item.id}`} className="link-row">
                {label}
              </Link>
            ) : (
              <details className="item-details">
                <summary className="link-row">{label}</summary>
                <ItemDetails item={item} linkLocation={false} />
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
