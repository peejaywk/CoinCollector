"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { send } from "@/lib/send";
import { read } from "@/offline/connection";
import { Writes } from "@/offline/connection-ui";
import { AddItemButton } from "../../../items/add-item";
import { IssueForm } from "../../issue-form";
import {
  countLabel,
  issueLabel,
  issuerHref,
  originLabel,
  yearRange,
  type CatalogueType,
  type Issue,
} from "../../labels";
import { NumistaSide } from "../../numista-photo";
import { TypeForm } from "../../type-form";
import { LinkToNumista, type Linked } from "./link-to-numista";

/** Browsing step three: one Type, its details and its Issues. */
export function TypeView({ id }: { id: string }) {
  const router = useRouter();
  const [type, setType] = useState<CatalogueType | null>(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editingIssueId, setEditingIssueId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    try {
      const response = await read(`/api/types/${id}`);
      if (response.status === 404) return setMissing(true);
      if (response.status >= 400) throw new Error(response.body.error ?? `Request failed (${response.status})`);
      const data = response.body;
      setType(data.type);
      setIssues(data.issues);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from the API
    void refresh();
  }, [refresh]);

  async function deleteType() {
    if (!type) return;
    const count = issues.length === 0 ? "" : ` and its ${issues.length} ${issues.length === 1 ? "Issue" : "Issues"}`;
    if (!window.confirm(`Delete “${type.title}”${count}? This can’t be undone.`)) return;
    try {
      await send(`/api/types/${type.id}`, "DELETE");
      router.push(issuerHref(type.issuer));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function refreshFromNumista() {
    if (!type) return;
    setError(null);
    setRefreshNote(null);
    setRefreshing(true);
    try {
      const data = await send(`/api/types/${type.id}/refresh`, "POST");
      setType(data.type);
      setIssues(data.issues);
      setRefreshNote(changesLabel(data.changes));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }

  function linked(data: Linked) {
    setType(data.type);
    setIssues(data.issues);
    setError(null);
    setEditing(false);
    setRefreshNote(linkedLabel(data.changes));
  }

  async function resolveIssue(issue: Issue, body: { action: "keep" } | { action: "merge"; into: string }) {
    setError(null);
    try {
      await send(`/api/issues/${issue.id}/resolve`, "POST", body);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function deleteIssue(issue: Issue) {
    if (!window.confirm(`Delete the ${issueLabel(issue)} Issue? This can’t be undone.`)) return;
    setError(null);
    try {
      await send(`/api/issues/${issue.id}`, "DELETE");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (missing) {
    return (
      <>
        <h1>Type not found</h1>
        <p>
          <Link href="/catalogue">Back to the catalogue</Link>
        </p>
      </>
    );
  }
  if (!type) return error ? <p className="error">{error}</p> : <p className="hint">Loading…</p>;

  const imported = type.origin === "numista";
  const numistaIssues = issues.filter((issue) => issue.origin === "numista");
  const unmatchedCount = issues.filter((issue) => issue.unmatchedOnLinkAt).length;
  const details: Array<[string, string | null]> = [
    ["Issuer", type.issuer],
    ["Denomination", type.denomination],
    ["Years", yearRange(type.yearFrom, type.yearTo)],
    ["Composition", type.composition],
    ["Weight", type.weightGrams === null ? null : `${type.weightGrams} g`],
    ["Diameter", type.diameterMm === null ? null : `${type.diameterMm} mm`],
    ["Thickness", type.thicknessMm === null ? null : `${type.thicknessMm} mm`],
    ["Shape", type.shape],
  ];

  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumbs">
        <Link href="/catalogue">Catalogue</Link>
        <Link href={issuerHref(type.issuer)}>{type.issuer}</Link>
      </nav>
      <h1>{type.title}</h1>
      <p className="row">
        <span className="badge">Origin: {originLabel(type.origin)}</span>
        {type.itemCount > 0 ? (
          <Link href={`/items?typeId=${type.id}`} className="badge">
            {countLabel(type.itemCount, "Item", "Items")}
          </Link>
        ) : (
          <span className="badge">No Items</span>
        )}
        {type.numistaId !== null && (
          <span className="hint">
            N# {type.numistaId} · Source: <a href={`https://en.numista.com/${type.numistaId}`}>Numista</a>
          </span>
        )}
      </p>
      {(type.images.obverse || type.images.reverse) && (
        <div className="numista-images">
          {type.images.obverse && <NumistaSide label="Obverse" image={type.images.obverse} />}
          {type.images.reverse && <NumistaSide label="Reverse" image={type.images.reverse} />}
        </div>
      )}

      {imported && (
        <div className="row">
          <span className="hint small">
            {type.lastRefreshedAt
              ? `Last refreshed from Numista ${new Date(type.lastRefreshedAt).toLocaleString("en-GB", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}`
              : "Not yet refreshed from Numista"}
          </span>
          <Writes>
            <button type="button" className="secondary" onClick={refreshFromNumista} disabled={refreshing}>
              {refreshing ? "Refreshing…" : "Refresh from Numista"}
            </button>
          </Writes>
        </div>
      )}
      {refreshNote && (
        <p role="status" className="hint">
          {refreshNote}
        </p>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {editing ? (
        <TypeForm
          type={type}
          submitLabel="Save"
          onSaved={() => {
            setEditing(false);
            void refresh();
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <dl className="details">
            {details
              .filter(([, value]) => value !== null)
              .map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
          {type.notes && <p className="notes">{type.notes}</p>}
          {imported && (
            <p className="hint small">
              Imported from Numista, so its details and Numista’s Issues can’t be edited here. You can add your own
              Issues.
            </p>
          )}
          <Writes>
            <div className="row">
              {!imported && (
                <button type="button" className="secondary" onClick={() => setEditing(true)}>
                  Edit Type
                </button>
              )}
              <button type="button" className="danger" onClick={deleteType}>
                Delete Type
              </button>
            </div>
          </Writes>
        </>
      )}

      {!imported && !editing && <LinkToNumista typeId={type.id} onLinked={linked} />}

      <h2>Issues</h2>
      {unmatchedCount > 0 && (
        <p className="hint">
          Linking couldn’t match {unmatchedCount === 1 ? "one of your Issues" : `${unmatchedCount} of your Issues`} to
          Numista’s. Merge each into a Numista Issue (its Items move with it), or keep it as your own.
        </p>
      )}
      {issues.length === 0 ? (
        <p className="hint">No Issues yet.</p>
      ) : (
        <ul className="list">
          {issues.map((issue) =>
            editingIssueId === issue.id ? (
              <li key={issue.id}>
                <IssueForm
                  typeId={type.id}
                  issue={issue}
                  submitLabel="Save"
                  onSaved={() => {
                    setEditingIssueId(null);
                    void refresh();
                  }}
                  onCancel={() => setEditingIssueId(null)}
                />
              </li>
            ) : (
              <li key={issue.id} className="row">
                <span className="grow">
                  <strong>{issueLabel(issue)}</strong>
                  <span className="hint small block">
                    {[
                      countLabel(issue.itemCount, "Item", "Items"),
                      issue.mintage === null ? null : `Mintage ${issue.mintage.toLocaleString("en-GB")}`,
                      issue.comment,
                      originLabel(issue.origin),
                      issue.removedFromNumistaAt ? "No longer on Numista: kept because it has Items" : null,
                      issue.unmatchedOnLinkAt ? "Not matched to Numista: to resolve" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {issue.unmatchedOnLinkAt && (
                    <Writes>
                      <span className="row">
                        <label className="field">
                          <span className="visually-hidden">Merge into</span>
                          <select
                            value={mergeTargets[issue.id] ?? ""}
                            onChange={(e) => setMergeTargets({ ...mergeTargets, [issue.id]: e.target.value })}
                          >
                            <option value="">Merge into…</option>
                            {numistaIssues.map((target) => (
                              <option key={target.id} value={target.id}>
                                {issueLabel(target)}
                                {target.comment ? ` (${target.comment})` : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="secondary"
                          disabled={!mergeTargets[issue.id]}
                          onClick={() => resolveIssue(issue, { action: "merge", into: mergeTargets[issue.id] })}
                        >
                          Merge
                        </button>
                        <button type="button" className="secondary" onClick={() => resolveIssue(issue, { action: "keep" })}>
                          Keep as mine
                        </button>
                      </span>
                    </Writes>
                  )}
                </span>
                <AddItemButton issueId={issue.id} label="Add Item" onAdded={() => void refresh()} />
                <Writes>
                  {issue.origin === "numista" && issue.removedFromNumistaAt && (
                    <button type="button" className="secondary" onClick={() => deleteIssue(issue)}>
                      Delete
                    </button>
                  )}
                  {issue.origin === "hand_entered" && (
                    <>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => {
                          setEditingIssueId(issue.id);
                          setError(null);
                        }}
                      >
                        Edit
                      </button>
                      <button type="button" className="secondary" onClick={() => deleteIssue(issue)}>
                        Delete
                      </button>
                    </>
                  )}
                </Writes>
              </li>
            ),
          )}
        </ul>
      )}

      <h3>Add an Issue</h3>
      <IssueForm typeId={type.id} submitLabel="Add Issue" onSaved={() => void refresh()} />
    </>
  );
}

/** "Linked to Numista: 2 Issues matched, 1 added, 1 to resolve." */
function linkedLabel(changes: Linked["changes"]) {
  const parts = [
    `${countLabel(changes.matched, "Issue", "Issues")} matched`,
    `${changes.added} added from Numista`,
    changes.unmatched && `${changes.unmatched} to resolve`,
  ].filter(Boolean);
  return `Linked to Numista: ${parts.join(", ")}.`;
}

/** "Refreshed: 1 Issue added, 2 updated." */
function changesLabel(changes: { added: number; updated: number; removed: number; flagged: number }) {
  const parts = [
    changes.added && `${countLabel(changes.added, "Issue", "Issues")} added`,
    changes.updated && `${changes.updated} updated`,
    changes.removed && `${changes.removed} removed`,
    changes.flagged && `${changes.flagged} no longer on Numista but kept for their Items`,
  ].filter(Boolean);
  return parts.length === 0 ? "Refreshed: no changes to the Issues." : `Refreshed: ${parts.join(", ")}.`;
}
