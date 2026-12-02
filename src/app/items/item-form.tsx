"use client";

import { useEffect, useState, type FormEvent } from "react";
import { send } from "@/lib/send";
import { Writes } from "@/offline/connection-ui";
import { issueLabel, type CatalogueType, type Issue } from "../catalogue/labels";
import { FINISH_LABELS, FINISHES, GRADES, type Finish, type Grade, type Item } from "./labels";

type Location = { id: string; name: string };

const text = (value: string | null | undefined) => value ?? "";
const orNull = (value: string) => (value.trim() === "" ? null : value);

/**
 * Records an Item against an Issue, or edits one. Editing can also move the Item to another
 * Issue, of the same Type or another.
 */
export function ItemForm({
  issueId,
  item,
  submitLabel,
  onSaved,
  onCancel,
}: {
  /** The Issue a new Item is recorded against. */
  issueId?: string;
  item?: Item;
  submitLabel: string;
  onSaved: (item: Item) => void;
  onCancel?: () => void;
}) {
  const [grade, setGrade] = useState<Grade | "">(item?.grade ?? "");
  const [finish, setFinish] = useState<Finish>(item?.finish ?? "business_strike");
  const [slabbed, setSlabbed] = useState(item?.slabGrade != null);
  const [slabCompany, setSlabCompany] = useState(text(item?.slabGrade?.company));
  const [slabGrade, setSlabGrade] = useState(text(item?.slabGrade?.grade));
  const [slabNumber, setSlabNumber] = useState(text(item?.slabGrade?.number));
  const [date, setDate] = useState(text(item?.acquisition.date));
  const [source, setSource] = useState(text(item?.acquisition.source));
  const [price, setPrice] = useState(text(item?.acquisition.price));
  const [currency, setCurrency] = useState(text(item?.acquisition.currency) || "GBP");
  const [locationId, setLocationId] = useState(text(item?.location?.id));
  const [position, setPosition] = useState(text(item?.position));
  const [notes, setNotes] = useState(text(item?.notes));
  const [locations, setLocations] = useState<Location[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Moving to another Issue (editing only).
  const [moveTypeId, setMoveTypeId] = useState(item?.issue.type.id ?? "");
  const [moveIssueId, setMoveIssueId] = useState(item?.issue.id ?? "");
  const [types, setTypes] = useState<CatalogueType[]>([]);
  const [typeIssues, setTypeIssues] = useState<Issue[]>([]);

  useEffect(() => {
    send("/api/locations", "GET")
      .then((data) => setLocations(data.locations))
      .catch((e: Error) => setError(e.message));
    if (item) {
      send("/api/types", "GET")
        .then((data) => setTypes(data.types))
        .catch((e: Error) => setError(e.message));
    }
  }, [item]);

  useEffect(() => {
    if (!item || moveTypeId === "") return;
    send(`/api/types/${moveTypeId}`, "GET")
      .then((data) => setTypeIssues(data.issues))
      .catch((e: Error) => setError(e.message));
  }, [item, moveTypeId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const body = {
      grade,
      finish,
      slabGrade: slabbed ? { company: slabCompany, grade: slabGrade, number: slabNumber } : null,
      acquisition: {
        date: orNull(date),
        source,
        price: orNull(price),
        currency: price.trim() === "" ? null : currency,
      },
      locationId: orNull(locationId),
      position: locationId === "" ? null : position,
      notes,
      ...(item && moveIssueId !== "" && moveIssueId !== item.issue.id ? { issueId: moveIssueId } : {}),
    };
    try {
      const data = item
        ? await send(`/api/items/${item.id}`, "PATCH", body)
        : await send(`/api/issues/${issueId}/items`, "POST", body);
      onSaved(data.item);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="form">
      <div className="field-row">
        <label className="field">
          <span>Grade</span>
          <select value={grade} onChange={(e) => setGrade(e.target.value as Grade)} required>
            <option value="" disabled>
              Choose…
            </option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Finish</span>
          <select value={finish} onChange={(e) => setFinish(e.target.value as Finish)}>
            {FINISHES.map((f) => (
              <option key={f} value={f}>
                {FINISH_LABELS[f]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="row choice">
        <input type="checkbox" checked={slabbed} onChange={(e) => setSlabbed(e.target.checked)} /> In a slab, with a
        Slab grade
      </label>
      {slabbed && (
        <div className="field-row">
          <label className="field">
            <span>Grading company</span>
            <input value={slabCompany} onChange={(e) => setSlabCompany(e.target.value)} maxLength={100} required />
          </label>
          <label className="field">
            <span>Slab grade</span>
            <input
              value={slabGrade}
              onChange={(e) => setSlabGrade(e.target.value)}
              maxLength={20}
              placeholder="e.g. AU55"
              required
            />
          </label>
          <label className="field">
            <span>Slab number</span>
            <input value={slabNumber} onChange={(e) => setSlabNumber(e.target.value)} maxLength={50} />
          </label>
        </div>
      )}

      <fieldset className="form plain">
        <legend>Acquisition</legend>
        <div className="field-row">
          <label className="field">
            <span>Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Acquisition source</span>
            <input
              value={source}
              onChange={(e) => setSource(e.target.value)}
              maxLength={200}
              placeholder="e.g. a dealer or coin fair"
            />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Price paid</span>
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
      </fieldset>

      <div className="field-row">
        <label className="field">
          <span>Location</span>
          <select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
            <option value="">None</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Position</span>
          <input
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            maxLength={200}
            placeholder="e.g. page 4, slot 12"
            disabled={locationId === ""}
          />
        </label>
      </div>

      <label className="field">
        <span>Notes</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} rows={3} />
      </label>

      {item && (
        <fieldset className="form plain">
          <legend>Issue</legend>
          <p className="hint small">Move this Item to another Issue if it was attributed wrongly.</p>
          <div className="field-row">
            <label className="field">
              <span>Type</span>
              <select
                value={moveTypeId}
                onChange={(e) => {
                  setMoveTypeId(e.target.value);
                  setMoveIssueId("");
                }}
              >
                {types.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.issuer}: {type.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Issue</span>
              <select value={moveIssueId} onChange={(e) => setMoveIssueId(e.target.value)} required>
                <option value="" disabled>
                  Choose…
                </option>
                {typeIssues.map((issue) => (
                  <option key={issue.id} value={issue.id}>
                    {issueLabel(issue)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row">
        <Writes>
          <button type="submit" disabled={saving}>
            {submitLabel}
          </button>
        </Writes>
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
