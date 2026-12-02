"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { send } from "@/lib/send";
import { itemSummary, itemTitle, priceLabel, statusLabel, type Item } from "../items/labels";

/** Items that have left the collection, most recently gone first, with what was paid and got. */
export function HistoryList() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    send("/api/history", "GET")
      .then((data) => setItems(data.items))
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <>
      <h1>History</h1>
      <p className="hint">Items you no longer own: sold, swapped or lost.</p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {items === null ? (
        !error && <p className="hint">Loading…</p>
      ) : items.length === 0 ? (
        <p className="hint">Nothing has left your collection yet.</p>
      ) : (
        <ul className="list">
          {items.map((item) => {
            const paid = priceLabel(item.acquisition.price, item.acquisition.currency);
            const acquired = [
              item.acquisition.date ? `Acquired ${item.acquisition.date}` : null,
              item.acquisition.source,
              paid ? `paid ${paid}` : null,
            ].filter(Boolean);
            return (
              <li key={item.id}>
                <Link href={`/items/${item.id}`} className="link-row">
                  <span className="block">{itemTitle(item)}</span>
                  <span className="block small">{statusLabel(item)}</span>
                  <span className="hint small block">
                    {item.issue.type.issuer} · {itemSummary(item)}
                  </span>
                  {acquired.length > 0 && <span className="hint small block">{acquired.join(" · ")}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
