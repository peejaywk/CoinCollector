"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { send } from "@/lib/send";
import type { CatalogueType } from "../catalogue/labels";
import { ItemList } from "./item-list";
import { GRADES, type Item } from "./labels";

type Filters = { typeId: string; issuer: string; year: string; grade: string; locationId: string };
type Location = { id: string; name: string };

/** The collection: every Item, filtered by Type, issuer, year, Grade and Location. */
export function ItemsBrowser({ initial }: { initial: Filters }) {
  const [filters, setFilters] = useState<Filters>(initial);
  const [items, setItems] = useState<Item[] | null>(null);
  const [issuers, setIssuers] = useState<string[]>([]);
  const [types, setTypes] = useState<CatalogueType[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    send("/api/issuers", "GET")
      .then((data) => setIssuers(data.issuers.map((i: { name: string }) => i.name)))
      .catch((e: Error) => setError(e.message));
    send("/api/types", "GET")
      .then((data) => setTypes(data.types))
      .catch((e: Error) => setError(e.message));
    send("/api/locations", "GET")
      .then((data) => setLocations(data.locations))
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value.trim() !== "")).toString();
    // The browser's own history API, which Next.js's router follows, rather than router.replace:
    // that would fetch the page from the server again, which fails offline.
    window.history.replaceState(null, "", query ? `/items?${query}` : "/items");
    send(`/api/items${query ? `?${query}` : ""}`, "GET")
      .then((data) => {
        setItems(data.items);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [filters]);

  const set = (field: keyof Filters) => (value: string) => setFilters((current) => ({ ...current, [field]: value }));
  const visibleTypes = filters.issuer ? types.filter((type) => type.issuer === filters.issuer) : types;
  const filtered = Object.values(filters).some((value) => value !== "");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Items</h1>
          <p className="hint">
            {items === null
              ? "Your coins."
              : `${items.length} ${items.length === 1 ? "Item" : "Items"}${filtered ? " match" : " owned"}`}
          </p>
        </div>
        <Link href="/catalogue" className="button">
          Add an Item
        </Link>
      </div>
      <form className="form" onSubmit={(e) => e.preventDefault()} aria-label="Filter Items">
        <div className="chips" role="group" aria-label="Grade">
          <span className="label">Grade</span>
          {["", ...GRADES].map((grade) => (
            <button
              key={grade || "any"}
              type="button"
              aria-pressed={filters.grade === grade}
              onClick={() => set("grade")(grade)}
            >
              {grade || "Any"}
            </button>
          ))}
        </div>
        <div className="field-row">
          <label className="field">
            <span>Issuer</span>
            <select
              value={filters.issuer}
              onChange={(e) => setFilters((current) => ({ ...current, issuer: e.target.value, typeId: "" }))}
            >
              <option value="">Any</option>
              {issuers.map((issuer) => (
                <option key={issuer} value={issuer}>
                  {issuer}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Type</span>
            <select value={filters.typeId} onChange={(e) => set("typeId")(e.target.value)}>
              <option value="">Any</option>
              {visibleTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Year</span>
            <input type="number" step={1} value={filters.year} onChange={(e) => set("year")(e.target.value)} />
          </label>
          <label className="field">
            <span>Location</span>
            <select value={filters.locationId} onChange={(e) => set("locationId")(e.target.value)}>
              <option value="">Any</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {filtered && (
          <div className="row">
            <button
              type="button"
              className="secondary"
              onClick={() => setFilters({ typeId: "", issuer: "", year: "", grade: "", locationId: "" })}
            >
              Clear filters
            </button>
          </div>
        )}
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {items === null ? (
        !error && <p className="hint">Loading…</p>
      ) : (
        <ItemList items={items} empty={filtered ? "No Items match these filters." : "No Items yet."} />
      )}
    </>
  );
}
