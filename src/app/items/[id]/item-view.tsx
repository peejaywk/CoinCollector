"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { send } from "@/lib/send";
import { issuerHref } from "../../catalogue/labels";
import { ItemForm } from "../item-form";
import { FINISH_LABELS, ITEM_STATUS_LABELS, itemTitle, priceLabel, type Item } from "../labels";
import { StatusForm } from "./status-form";
import { ItemPhotos } from "./item-photos";

/** One Item: its details, with editing, moving, changing its status and deleting. */
export function ItemView({ id }: { id: string }) {
  const router = useRouter();
  const [item, setItem] = useState<Item | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/items/${id}`);
    if (response.status === 404) return setMissing(true);
    try {
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      setItem((await response.json()).item);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from the API
    void refresh();
  }, [refresh]);

  async function deleteItem() {
    if (!item) return;
    if (!window.confirm(`Delete this ${itemTitle(item)} Item and its photos? This can’t be undone.`)) return;
    try {
      await send(`/api/items/${item.id}`, "DELETE");
      router.push(`/catalogue/types/${item.issue.type.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function revertToOwned() {
    if (!item) return;
    try {
      setItem((await send(`/api/items/${item.id}/status`, "PUT", { status: "owned" })).item);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (missing) {
    return (
      <>
        <h1>Item not found</h1>
        <p>
          <Link href="/items">Back to your Items</Link>
        </p>
      </>
    );
  }
  if (!item) return error ? <p className="error">{error}</p> : <p className="hint">Loading…</p>;

  const type = item.issue.type;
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
      <nav className="breadcrumbs" aria-label="Breadcrumbs">
        <Link href="/catalogue">Catalogue</Link>
        <Link href={issuerHref(type.issuer)}>{type.issuer}</Link>
        <Link href={`/catalogue/types/${type.id}`}>{type.title}</Link>
      </nav>
      <h1>{itemTitle(item)}</h1>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {editing ? (
        <ItemForm
          item={item}
          submitLabel="Save"
          onSaved={(saved) => {
            setItem(saved);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : changingStatus ? (
        <StatusForm
          item={item}
          onSaved={(saved) => {
            setItem(saved);
            setChangingStatus(false);
          }}
          onCancel={() => setChangingStatus(false)}
        />
      ) : (
        <>
          <dl className="details">
            {details
              .filter(([, value]) => value !== null)
              .map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {label === "Location" && item.location ? (
                      <Link href={`/locations/${item.location.id}`}>{value}</Link>
                    ) : (
                      value
                    )}
                  </dd>
                </div>
              ))}
          </dl>
          {item.notes && <p className="notes">{item.notes}</p>}
          <div className="row">
            <button type="button" className="secondary" onClick={() => setEditing(true)}>
              Edit or move
            </button>
            {item.status === "owned" ? (
              <button type="button" className="secondary" onClick={() => setChangingStatus(true)}>
                Sold, swapped or lost
              </button>
            ) : (
              <button type="button" className="secondary" onClick={revertToOwned}>
                Back to Owned
              </button>
            )}
            <button type="button" className="danger" onClick={deleteItem}>
              Delete Item
            </button>
          </div>
          <ItemPhotos itemId={item.id} />
        </>
      )}
    </>
  );
}
