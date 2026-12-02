"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { send } from "@/lib/send";
import { WriteLink } from "@/offline/connection-ui";
import { countLabel, issuerHref, originLabel, yearRange, type CatalogueType } from "./labels";

type Issuer = { name: string; typeCount: number };

/** Browsing step one (every issuer) or step two (one issuer's Types). */
export function CatalogueBrowser({ issuer }: { issuer?: string }) {
  return issuer === undefined ? <Issuers /> : <IssuerTypes issuer={issuer} />;
}

function Issuers() {
  const [issuers, setIssuers] = useState<Issuer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    send("/api/issuers", "GET")
      .then((data) => setIssuers(data.issuers))
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <>
      <div className="row">
        <h1 className="grow">Catalogue</h1>
        <WriteLink href="/catalogue/numista" className="button">
          Import from Numista
        </WriteLink>
        <WriteLink href="/catalogue/types/new" className="button">
          New Type
        </WriteLink>
      </div>
      <p className="hint">Types by issuer. Pick an issuer to see its Types.</p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {issuers === null ? (
        !error && <p className="hint">Loading…</p>
      ) : issuers.length === 0 ? (
        <p className="hint">No Types yet. Import one from Numista, or add one with “New Type”.</p>
      ) : (
        <ul className="list">
          {issuers.map((issuer) => (
            <li key={issuer.name}>
              <Link href={issuerHref(issuer.name)} className="row link-row">
                <span className="grow">{issuer.name}</span>
                <span className="hint">
                  {issuer.typeCount} {issuer.typeCount === 1 ? "Type" : "Types"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function IssuerTypes({ issuer }: { issuer: string }) {
  const [types, setTypes] = useState<CatalogueType[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    send(`/api/types?issuer=${encodeURIComponent(issuer)}`, "GET")
      .then((data) => setTypes(data.types))
      .catch((e: Error) => setError(e.message));
  }, [issuer]);

  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumbs">
        <Link href="/catalogue">Catalogue</Link>
      </nav>
      <div className="row">
        <h1 className="grow">{issuer}</h1>
        <WriteLink href={`/catalogue/types/new?issuer=${encodeURIComponent(issuer)}`} className="button">
          New Type
        </WriteLink>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {types === null ? (
        !error && <p className="hint">Loading…</p>
      ) : types.length === 0 ? (
        <p className="hint">No Types for this issuer.</p>
      ) : (
        <ul className="list">
          {types.map((type) => (
            <li key={type.id}>
              <Link href={`/catalogue/types/${type.id}`} className="link-row">
                <span className="row">
                  <span className="grow">{type.title}</span>
                  <span className="hint">{yearRange(type.yearFrom, type.yearTo)}</span>
                </span>
                <span className="hint small">
                  {[
                    type.denomination,
                    countLabel(type.issueCount, "Issue", "Issues"),
                    countLabel(type.itemCount, "Item", "Items"),
                    originLabel(type.origin),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
