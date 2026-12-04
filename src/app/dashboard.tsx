"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { GRADES } from "@/collection/grades";
import type { CatalogueType } from "@/catalogue/catalogue";
import type { LocationSummary } from "@/locations/locations";
import { send } from "@/lib/send";
import { WriteLink } from "@/offline/connection-ui";
import { progressLabel, type Goal } from "./goals/labels";
import { AddItemButton } from "./items/add-item";
import type { Item } from "./items/labels";

type Collection = { items: Item[]; goals: Goal[]; types: CatalogueType[]; locations: LocationSummary[] };

/**
 * The collection at a glance: totals, Goals' progress, Items by Grade and by Location. Worked out
 * from the same API reads as the other screens, so it shows offline from the saved copy too.
 */
export function Dashboard() {
  const [collection, setCollection] = useState<Collection | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    Promise.all([
      send("/api/items", "GET"),
      send("/api/goals", "GET"),
      send("/api/types", "GET"),
      send("/api/locations", "GET"),
    ])
      .then(([items, goals, types, locations]) =>
        setCollection({ items: items.items, goals: goals.goals, types: types.types, locations: locations.locations }),
      )
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Your collection</h1>
          {collection && <p className="hint">{summary(collection)}</p>}
        </div>
        <div className="row">
          <WriteLink href="/catalogue/numista" className="button secondary-button">
            Import from Numista
          </WriteLink>
          <AddItemButton onAdded={load} />
        </div>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!collection ? !error && <p className="hint">Loading…</p> : <Overview collection={collection} />}
    </>
  );
}

function Overview({ collection }: { collection: Collection }) {
  const { items, goals, types, locations } = collection;
  const filled = goals.reduce((sum, goal) => sum + goal.progress.filled, 0);
  const places = goals.reduce((sum, goal) => sum + goal.progress.total, 0);
  const spent = spending(items);
  const byGrade = GRADES.map((grade) => ({ grade, count: items.filter((item) => item.grade === grade).length }));
  const mostInAGrade = Math.max(1, ...byGrade.map(({ count }) => count));
  const unplaced = items.filter((item) => item.location === null).length;

  return (
    <>
      <section className="stats" aria-label="Totals">
        <Stat label="Items owned" value={String(items.length)} note={plural(new Set(items.map((i) => i.issue.id)).size, "Issue")} />
        <Stat
          label="Types"
          value={String(types.length)}
          note={plural(new Set(types.map((type) => type.issuer)).size, "Issuer")}
        />
        <Stat
          label="Goals"
          value={places === 0 ? "None yet" : `${filled} of ${places}`}
          note={places === 0 ? "Set one on the Goals page" : "Issue places filled"}
        />
        <Stat label="Spent" value={spent.total} note={spent.note} />
      </section>

      <div className="dashboard">
        <section className="card wide">
          <div className="card-head">
            <h2>Goals</h2>
            <Link href="/goals">All Goals →</Link>
          </div>
          {goals.length === 0 ? (
            <p className="hint">No Goals yet. A Goal is a set of Issues you want, such as every 50p.</p>
          ) : (
            goals.map((goal) => {
              const share = goal.progress.total === 0 ? 0 : goal.progress.filled / goal.progress.total;
              return (
                <Link key={goal.id} href={`/goals/${goal.id}`} className="goal-progress">
                  <div>
                    <strong>{goal.name}</strong>
                    <span className="hint small">{progressLabel(goal)}</span>
                  </div>
                  <div className="meter" role="img" aria-label={progressLabel(goal)}>
                    <span style={{ width: `${share * 100}%` }} />
                  </div>
                  <span className="hint small">
                    {goal.minimumGrade ? `Minimum grade ${goal.minimumGrade}` : "Any grade"}
                  </span>
                </Link>
              );
            })
          )}
        </section>

        <div className="stack">
          <section className="card">
            <h2>Items by Grade</h2>
            <div className="bars">
              {byGrade.map(({ grade, count }) => (
                <div key={grade}>
                  <span>{grade}</span>
                  <div className="meter" role="img" aria-label={`${plural(count, "Item")} at ${grade}`}>
                    <span style={{ width: `${(count / mostInAGrade) * 100}%` }} />
                  </div>
                  <span>{count}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Locations</h2>
              <Link href="/locations">All Locations →</Link>
            </div>
            <ul className="list">
              {locations.map((location) => (
                <li key={location.id}>
                  <Link href={`/locations/${location.id}`} className="link-row row">
                    <span className="grow">{location.name}</span>
                    <span className="hint small">{plural(location.itemCount, "Item")}</span>
                  </Link>
                </li>
              ))}
              {unplaced > 0 && (
                <li className="row">
                  <span className="grow hint">No Location</span>
                  <span className="hint small">{plural(unplaced, "Item")}</span>
                </li>
              )}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="card stat">
      <span className="label">{label}</span>
      <strong>{value}</strong>
      <span className="hint small">{note}</span>
    </div>
  );
}

function summary({ items, types, locations }: Collection) {
  return `${plural(items.length, "Item")} owned across ${plural(types.length, "Type")} and ${plural(locations.length, "Location")}.`;
}

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * What the Owned Items cost, per currency: "£35.50", or "35.50 GBP + 12.00 EUR". Prices are
 * decimal strings, so they're added in pence (hundredths) to stay exact.
 */
export function spending(items: Item[]): { total: string; note: string } {
  const hundredths = new Map<string, number>();
  let priced = 0;
  for (const { acquisition } of items) {
    if (acquisition.price === null) continue;
    priced += 1;
    const [whole, fraction = ""] = acquisition.price.split(".");
    const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    const currency = acquisition.currency ?? "";
    hundredths.set(currency, (hundredths.get(currency) ?? 0) + amount);
  }
  if (priced === 0) return { total: "—", note: "No prices recorded" };
  const totals = [...hundredths].map(([currency, amount]) => money(amount, currency));
  return { total: totals.join(" + "), note: `on ${plural(priced, "priced Acquisition")}` };
}

function money(hundredths: number, currency: string) {
  const value = hundredths / 100;
  if (currency === "") return value.toFixed(2);
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}
