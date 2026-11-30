import Link from "next/link";
import { itemSummary, itemTitle, type Item } from "./labels";

/** A list of Items, each linking to its own page. */
export function ItemList({ items, empty }: { items: Item[]; empty: string }) {
  if (items.length === 0) return <p className="hint">{empty}</p>;
  return (
    <ul className="list">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={`/items/${item.id}`} className="link-row">
            <span className="block">{itemTitle(item)}</span>
            <span className="hint small block">
              {item.issue.type.issuer} · {itemSummary(item)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
