import Link from "next/link";
import { FINISH_LABELS, ITEM_STATUS_LABELS, priceLabel, type Item } from "./labels";

/** An Item's details: status, Grade, Finish, Slab grade, Location and Position, Acquisition and notes. */
export function ItemDetails({ item, linkLocation = true }: { item: Item; linkLocation?: boolean }) {
  const details: Array<[string, string | null]> = [
    ["Status", ITEM_STATUS_LABELS[item.status]],
    [item.status === "owned" ? "" : `${ITEM_STATUS_LABELS[item.status]} on`, item.statusDate],
    ["Sale price", item.sale ? priceLabel(item.sale.price, item.sale.currency) : null],
    ["Grade", item.grade],
    ["Finish", FINISH_LABELS[item.finish]],
    ["Slab grade", item.slabGrade ? `${item.slabGrade.company} ${item.slabGrade.grade}` : null],
    ["Slab number", item.slabGrade?.number ?? null],
    ["Location", item.location?.name ?? null],
    ["Position", item.position],
    ["Acquired", item.acquisition.date],
    ["Acquisition source", item.acquisition.source],
    ["Price paid", priceLabel(item.acquisition.price, item.acquisition.currency)],
  ];
  return (
    <>
      <dl className="details">
        {details
          .filter(([, value]) => value !== null)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {label === "Location" && item.location && linkLocation ? (
                  <Link href={`/locations/${item.location.id}`}>{value}</Link>
                ) : (
                  value
                )}
              </dd>
            </div>
          ))}
      </dl>
      {item.notes && <p className="notes">{item.notes}</p>}
    </>
  );
}
