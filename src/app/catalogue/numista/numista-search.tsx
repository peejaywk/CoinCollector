"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { NumistaSearchResult } from "@/catalogue/numista-import";
import { Writes } from "@/offline/connection-ui";
import { NumistaPhoto } from "../numista-photo";
import { yearRange } from "../labels";

type Mode = "text" | "reference";
type Results = { total: number; page: number; pageSize: number; types: NumistaSearchResult[] };
type Problem = { message: string; typeId?: string };

/** Finds Types on Numista, by text or catalogue reference, and imports one into the catalogue. */
export function NumistaSearch() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("text");
  const [text, setText] = useState("");
  const [catalogue, setCatalogue] = useState("KM");
  const [number, setNumber] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState<number | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  async function search(params: string, page: number) {
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(`/api/numista/types?${params}&page=${page}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? `Search failed (${response.status})`);
      setQuery(params);
      setResults((previous) =>
        page > 1 && previous ? { ...data, types: [...previous.types, ...data.types] } : (data as Results),
      );
    } catch (e) {
      setProblem({ message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const params =
      mode === "text"
        ? new URLSearchParams({ q: text })
        : new URLSearchParams({ catalogue: catalogue.trim(), number: number.trim() });
    setResults(null);
    void search(params.toString(), 1);
  }

  async function importType(numistaId: number) {
    setImporting(numistaId);
    setProblem(null);
    try {
      const response = await fetch(`/api/numista/types/${numistaId}/import`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setProblem({ message: data.error ?? `Import failed (${response.status})`, typeId: data.typeId });
        return;
      }
      router.push(`/catalogue/types/${data.type.id}`);
    } catch (e) {
      setProblem({ message: (e as Error).message });
    } finally {
      setImporting(null);
    }
  }

  const more = results !== null && results.types.length < results.total;

  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumbs">
        <Link href="/catalogue">Catalogue</Link>
      </nav>
      <h1>Import from Numista</h1>
      <p className="hint">
        Find a Type on <a href="https://en.numista.com/">Numista</a> and import it with all its Issues. Imported
        details stay as Numista has them; you can still add your own Issues.
      </p>

      <Writes>
        <form className="form" onSubmit={submit}>
          <fieldset className="row choice">
            <legend className="visually-hidden">Search by</legend>
            <label className="row">
              <input type="radio" name="mode" checked={mode === "text"} onChange={() => setMode("text")} /> Text
            </label>
            <label className="row">
              <input type="radio" name="mode" checked={mode === "reference"} onChange={() => setMode("reference")} />{" "}
              Catalogue reference
            </label>
          </fieldset>
          {mode === "text" ? (
            <label className="field">
              <span>Search</span>
              <input
                type="search"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="e.g. halfpenny Elizabeth II"
                required
              />
            </label>
          ) : (
            <div className="field-row">
              <label className="field">
                <span>Catalogue code</span>
                <input value={catalogue} onChange={(e) => setCatalogue(e.target.value)} placeholder="KM" required />
              </label>
              <label className="field">
                <span>Number</span>
                <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="e.g. 896" required />
              </label>
            </div>
          )}
          <div className="row">
            <button type="submit" disabled={busy}>
              {busy && !more ? "Searching…" : "Search"}
            </button>
          </div>
        </form>

        {problem && (
          <p role="alert" className="error">
            {problem.message}
            {problem.typeId && (
              <>
                {" "}
                <Link href={`/catalogue/types/${problem.typeId}`}>Open the Type already in the catalogue</Link>
              </>
            )}
          </p>
        )}

        {results && (
          <>
            <p className="hint">
              {results.total === 0
                ? "Nothing found on Numista."
                : `${results.total} ${results.total === 1 ? "Type" : "Types"} found on Numista.`}
            </p>
            <ul className="list">
              {results.types.map((type) => (
                <li key={type.numistaId} className="row">
                  {type.thumbnailUrl && (
                    <NumistaPhoto
                      src={type.thumbnailUrl}
                      href={`https://en.numista.com/${type.numistaId}`}
                      alt={`${type.title}, on Numista`}
                      size={56}
                    />
                  )}
                  <span className="grow">
                    <strong>{type.title}</strong>
                    <span className="hint small block">
                      {[`N# ${type.numistaId}`, type.issuer, yearRange(type.yearFrom, type.yearTo)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {type.typeId ? (
                    <Link href={`/catalogue/types/${type.typeId}`} className="small">
                      In catalogue
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      disabled={importing !== null}
                      onClick={() => importType(type.numistaId)}
                    >
                      {importing === type.numistaId ? "Importing…" : "Import"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {more && query && (
              <button type="button" className="secondary" disabled={busy} onClick={() => search(query, results.page + 1)}>
                {busy ? "Loading…" : "More results"}
              </button>
            )}
            <p className="hint small">Search results and photos from Numista.</p>
          </>
        )}
      </Writes>
    </>
  );
}
