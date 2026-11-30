"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { send } from "@/lib/send";
import { issueLabel, issuerHref, type CatalogueType, type Issue } from "../../catalogue/labels";
import { ItemForm } from "../item-form";

/** Records a new Item against the Issue named in the URL (`/items/new?issue=…`). */
export function NewItem({ issueId }: { issueId: string }) {
  const router = useRouter();
  const [found, setFound] = useState<{ issue: Issue; type: CatalogueType } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    send(`/api/issues/${encodeURIComponent(issueId)}`, "GET")
      .then((data) => setFound(data))
      .catch((e: Error) => setError(e.message));
  }, [issueId]);

  if (error) {
    return (
      <>
        <h1>New Item</h1>
        <p className="error">{error}. Pick an Issue from a Type in the catalogue.</p>
        <p>
          <Link href="/catalogue">Go to the catalogue</Link>
        </p>
      </>
    );
  }
  if (!found) return <p className="hint">Loading…</p>;

  const typeHref = `/catalogue/types/${found.type.id}`;
  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumbs">
        <Link href="/catalogue">Catalogue</Link>
        <Link href={issuerHref(found.type.issuer)}>{found.type.issuer}</Link>
        <Link href={typeHref}>{found.type.title}</Link>
      </nav>
      <h1>New Item</h1>
      <p className="hint">
        A coin of {found.type.title}, {issueLabel(found.issue)}.
      </p>
      <ItemForm
        issueId={found.issue.id}
        submitLabel="Add Item"
        onSaved={(item) => router.push(`/items/${item.id}`)}
        onCancel={() => router.push(typeHref)}
      />
    </>
  );
}
