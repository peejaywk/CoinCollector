"use client";

import { useState, type FormEvent } from "react";
import { send } from "@/lib/send";
import { Writes } from "@/offline/connection-ui";
import { ITEM_STATUS_LABELS, LEFT_STATUSES, type Item, type LeftStatus } from "../labels";

const today = () => new Date().toISOString().slice(0, 10);

/** Marks an Item Sold, Swapped or Lost, with the date and (if Sold) the sale price. */
export function StatusForm({
  item,
  onSaved,
  onCancel,
}: {
  item: Item;
  onSaved: (item: Item) => void;
  onCancel: () => void;
}) {
  const [status, setStatus] = useState<LeftStatus>("sold");
  const [date, setDate] = useState(today());
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState(item.acquisition.currency ?? "GBP");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const sale = status === "sold" && price.trim() !== "" ? { price, currency } : null;
      const data = await send(`/api/items/${item.id}/status`, "PUT", { status, date, sale });
      onSaved(data.item);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={save}>
      <fieldset className="row choice">
        <legend className="visually-hidden">New status</legend>
        {LEFT_STATUSES.map((value) => (
          <label key={value} className="row">
            <input type="radio" name="status" checked={status === value} onChange={() => setStatus(value)} />
            {ITEM_STATUS_LABELS[value]}
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span>Date</span>
        <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      {status === "sold" && (
        <div className="field-row">
          <label className="field">
            <span>Sale price</span>
            <input type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          <label className="field">
            <span>Currency</span>
            <input
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
              maxLength={3}
              pattern="[A-Za-z]{3}"
              title="A three-letter code such as GBP"
            />
          </label>
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row">
        <Writes>
          <button type="submit" disabled={saving}>
            Mark {ITEM_STATUS_LABELS[status]}
          </button>
        </Writes>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
