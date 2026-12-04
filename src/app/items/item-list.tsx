"use client";

import Link from "next/link";
import { useConnection } from "@/offline/connection-ui";
import { ItemDetails } from "./item-details";
import { FINISH_LABELS, itemTitle, priceLabel, type Item } from "./labels";

export type ItemView = "cards" | "table";

/**
 * Items as coin cards or as a table, each linking to its own page. Offline, an Item's page may
 * not be saved on the device, so a card opens in place instead, with its details from the saved
 * copy, and a table row isn't a link.
 */
export function ItemList({ items, empty, view = "cards" }: { items: Item[]; empty: string; view?: ItemView }) {
  const { online } = useConnection();
  if (items.length === 0) return <p className="hint">{empty}</p>;
  if (view === "table") return <ItemTable items={items} online={online} />;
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

function ItemTable({ items, online }: { items: Item[]; online: boolean }) {
  return (
    <div className="table-scroll">
      <table className="item-table">
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">Issuer</th>
            <th scope="col">Grade</th>
            <th scope="col">Finish</th>
            <th scope="col">Location</th>
            <th scope="col">Acquired</th>
            <th scope="col" className="number">
              Price paid
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <th scope="row">
                {online ? <Link href={`/items/${item.id}`}>{itemTitle(item)}</Link> : itemTitle(item)}
              </th>
              <td>{item.issue.type.issuer}</td>
              <td>
                <span className="badge grade">{item.grade}</span>
                {item.slabGrade && <span className="hint small">{` ${item.slabGrade.company} ${item.slabGrade.grade}`}</span>}
              </td>
              <td>{FINISH_LABELS[item.finish]}</td>
              <td>{item.location ? [item.location.name, item.position].filter(Boolean).join(", ") : "No Location"}</td>
              <td className="mono">{item.acquisition.date ?? "—"}</td>
              <td className="number mono">{priceLabel(item.acquisition.price, item.acquisition.currency) ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
