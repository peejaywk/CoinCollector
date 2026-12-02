"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { NumistaSearchResult } from "@/catalogue/numista-import";
import { send } from "@/lib/send";
import { changed } from "@/offline/connection";
import { Writes } from "@/offline/connection-ui";
import { yearRange, type CatalogueType, type Issue } from "../../labels";
import { NumistaPhoto } from "../../numista-photo";

export type Linked = {
  type: CatalogueType;
  issues: Issue[];
  changes: { matched: number; added: number; unmatched: number };
  unmatched: Issue[];
};

/** Links a hand-entered Type to its Numista N#, found by search or typed in. */
export function LinkToNumista({ typeId, onLinked }: { typeId: string; onLinked: (linked: Linked) => void }) {
  const [text, setText] = useState("");
  const [numistaId, setNumistaId] = useState("");
  const [results, setResults] = useState<NumistaSearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; typeId?: string } | null>(null);

  async function search(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const data = await send(`/api/numista/types?${new URLSearchParams({ q: text })}`, "GET");
      setResults(data.types);
    } catch (e) {
      setProblem({ message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function link(id: number) {
    const title = results?.find((result) => result.numistaId === id)?.title;
    const what = title ? `“${title}” (N# ${id})` : `N# ${id}`;
    const ok = window.confirm(
      `Link this Type to ${what}? Its details will be replaced by Numista’s, and your Issues matched to Numista’s by year and mint mark.`,
    );
    if (!ok) return;
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(`/api/types/${typeId}/link`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ numistaId: id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setProblem({ message: data.error ?? `Linking failed (${response.status})`, typeId: data.typeId });
        return;
      }
      changed(); // Linking can rename the Type, which the saved copy shows on its Items.
      onLinked(data as Linked);
    } catch (e) {
      setProblem({ message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function linkTyped(event: FormEvent) {
    event.preventDefault();
    const id = Number(numistaId.trim().replace(/^N#\s*/i, ""));
    if (!Number.isSafeInteger(id) || id < 1) return setProblem({ message: "An N# is a positive whole number" });
    void link(id);
  }

  return (
    <section className="form">
      <h2>Link to Numista</h2>
      <p className="hint small">
        If Numista now catalogues this Type, Link it to its N#. Your Issues are matched to Numista’s by year and mint
        mark, so their Items stay attached. Any that can’t be matched are listed for you to resolve.
      </p>
      <Writes>
        <form className="row" onSubmit={search}>
          <label className="field grow">
            <span>Search Numista</span>
            <input type="search" value={text} onChange={(e) => setText(e.target.value)} required />
          </label>
          <button type="submit" className="secondary" disabled={busy}>
            Search
          </button>
        </form>
        <form className="row" onSubmit={linkTyped}>
          <label className="field grow">
            <span>Or type its N#</span>
            <input inputMode="numeric" value={numistaId} onChange={(e) => setNumistaId(e.target.value)} required />
          </label>
          <button type="submit" disabled={busy}>
            Link
          </button>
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

        {results &&
          (results.length === 0 ? (
            <p className="hint">Nothing on Numista matches that.</p>
          ) : (
            <ul className="list">
              {results.map((result) => (
                <li key={result.numistaId} className="row">
                  {result.thumbnailUrl && (
                    <NumistaPhoto
                      src={result.thumbnailUrl}
                      href={`https://en.numista.com/${result.numistaId}`}
                      alt={`${result.title}, on Numista`}
                      size={56}
                    />
                  )}
                  <span className="grow">
                    <strong>{result.title}</strong>
                    <span className="hint small block">
                      {[`N# ${result.numistaId}`, result.issuer, yearRange(result.yearFrom, result.yearTo)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {result.typeId ? (
                    <Link href={`/catalogue/types/${result.typeId}`}>In the catalogue</Link>
                  ) : (
                    <button type="button" onClick={() => link(result.numistaId)} disabled={busy}>
                      Link
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ))}
      </Writes>
    </section>
  );
}
