"use client";

import { useEffect, useState, type FormEvent } from "react";
import { send } from "@/lib/send";
import { Writes } from "@/offline/connection-ui";
import type { CatalogueType } from "./labels";

const textFields = ["issuer", "title", "denomination", "composition", "shape", "notes"] as const;
const numberFields = ["yearFrom", "yearTo", "weightGrams", "diameterMm", "thicknessMm"] as const;
type Field = (typeof textFields)[number] | (typeof numberFields)[number];
type Values = Record<Field, string>;

function initialValues(type?: CatalogueType): Values {
  const values = {} as Values;
  for (const field of [...textFields, ...numberFields]) {
    const value = type?.[field];
    values[field] = value === null || value === undefined ? "" : String(value);
  }
  return values;
}

/** The fields of a hand-entered Type, for creating one or editing it. */
export function TypeForm({
  type,
  defaultIssuer,
  submitLabel,
  onSaved,
  onCancel,
}: {
  type?: CatalogueType;
  defaultIssuer?: string;
  submitLabel: string;
  onSaved: (type: CatalogueType) => void;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState<Values>(() => ({
    ...initialValues(type),
    ...(type ? {} : { issuer: defaultIssuer ?? "" }),
  }));
  const [issuers, setIssuers] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    send("/api/issuers", "GET")
      .then((data) => setIssuers(data.issuers.map((issuer: { name: string }) => issuer.name)))
      .catch(() => {});
  }, []);

  function set(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const body: Record<string, string | number | null> = {};
    for (const field of textFields) body[field] = values[field];
    for (const field of numberFields) body[field] = values[field].trim() === "" ? null : Number(values[field]);
    try {
      const data = type
        ? await send(`/api/types/${type.id}`, "PATCH", body)
        : await send("/api/types", "POST", body);
      onSaved(data.type);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function input(field: Field, label: string, props: Record<string, unknown> = {}) {
    return (
      <label className="field">
        <span>{label}</span>
        <input value={values[field]} onChange={(e) => set(field, e.target.value)} {...props} />
      </label>
    );
  }

  return (
    <form onSubmit={submit} className="form">
      {input("issuer", "Issuer", { required: true, maxLength: 200, list: "issuers", placeholder: "e.g. United Kingdom" })}
      <datalist id="issuers">
        {issuers.map((issuer) => (
          <option key={issuer} value={issuer} />
        ))}
      </datalist>
      {input("title", "Title", { required: true, maxLength: 300, placeholder: "e.g. ½ Penny - Elizabeth II" })}
      {input("denomination", "Denomination", { maxLength: 100, placeholder: "e.g. ½ Penny" })}
      <div className="field-row">
        {input("yearFrom", "From year", { type: "number", step: 1 })}
        {input("yearTo", "To year", { type: "number", step: 1 })}
      </div>
      {input("composition", "Composition", { maxLength: 200, placeholder: "e.g. Bronze" })}
      <div className="field-row">
        {input("weightGrams", "Weight (g)", { type: "number", step: "any", min: 0 })}
        {input("diameterMm", "Diameter (mm)", { type: "number", step: "any", min: 0 })}
        {input("thicknessMm", "Thickness (mm)", { type: "number", step: "any", min: 0 })}
      </div>
      {input("shape", "Shape", { maxLength: 100, placeholder: "e.g. Round" })}
      <label className="field">
        <span>Notes</span>
        <textarea value={values.notes} onChange={(e) => set("notes", e.target.value)} maxLength={5000} rows={3} />
      </label>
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
