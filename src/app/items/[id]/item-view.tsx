"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { send } from "@/lib/send";
import { read } from "@/offline/connection";
import { Writes } from "@/offline/connection-ui";
import { issuerHref } from "../../catalogue/labels";
import { ItemDetails } from "../item-details";
import { ItemForm } from "../item-form";
import { FINISH_LABELS, ITEM_STATUS_LABELS, itemTitle, type Item } from "../labels";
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
    try {
      const response = await read(`/api/items/${id}`);
      if (response.status === 404) return setMissing(true);
      if (response.status >= 400) throw new Error(response.body.error ?? `Request failed (${response.status})`);
      setItem(response.body.item);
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

  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumbs">
        <Link href="/catalogue">Catalogue</Link>
        <Link href={issuerHref(type.issuer)}>{type.issuer}</Link>
        <Link href={`/catalogue/types/${type.id}`}>{type.title}</Link>
      </nav>
      <h1>{itemTitle(item)}</h1>
      <div className="badges">
        <span className={item.status === "owned" ? "badge owned" : "badge"}>{ITEM_STATUS_LABELS[item.status]}</span>
        <span className="badge grade">{item.grade}</span>
        {item.finish !== "business_strike" && <span className="badge">{FINISH_LABELS[item.finish]}</span>}
        {item.slabGrade && <span className="badge">Slabbed</span>}
      </div>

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
          <Writes>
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
          </Writes>
          <ItemDetails item={item} />
          <section className="card">
            <ItemPhotos itemId={item.id} />
          </section>
        </>
      )}
    </>
  );
}
