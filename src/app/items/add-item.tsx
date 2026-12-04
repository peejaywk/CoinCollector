"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { send } from "@/lib/send";
import { NEEDS_CONNECTION, useConnection } from "@/offline/connection-ui";
import { issueLabel, type CatalogueType, type Issue } from "../catalogue/labels";
import { ItemForm } from "./item-form";
import type { Item } from "./labels";

/**
 * A button that opens the Add an Item dialog over the current screen. Given an Issue, the dialog
 * records the Item against it; otherwise it first asks for the Type and Issue. Offline it's
 * disabled, like every other control that changes something.
 */
export function AddItemButton({
  issueId,
  label = "Add an Item",
  className,
  onAdded,
}: {
  issueId?: string;
  label?: string;
  className?: string;
  onAdded?: (item: Item) => void;
}) {
  const { online } = useConnection();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!online}
        title={online ? undefined : NEEDS_CONNECTION}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open && (
        <AddItemDialog
          issueId={issueId}
          onClose={() => setOpen(false)}
          onAdded={(item) => {
            setOpen(false);
            onAdded?.(item);
          }}
        />
      )}
    </>
  );
}

function AddItemDialog({
  issueId,
  onClose,
  onAdded,
}: {
  issueId?: string;
  onClose: () => void;
  onAdded: (item: Item) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [types, setTypes] = useState<CatalogueType[]>([]);
  const [typeId, setTypeId] = useState("");
  const [issues, setIssues] = useState<Issue[]>([]);
  const [chosenIssueId, setChosenIssueId] = useState(issueId ?? "");
  const [given, setGiven] = useState<{ issue: Issue; type: CatalogueType } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // A modal dialog: the rest of the page is inert until it closes, and Escape closes it.
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (issueId) {
      send(`/api/issues/${encodeURIComponent(issueId)}`, "GET")
        .then((data) => setGiven(data))
        .catch((e: Error) => setError(e.message));
    } else {
      send("/api/types", "GET")
        .then((data) => setTypes(data.types))
        .catch((e: Error) => setError(e.message));
    }
  }, [issueId]);

  useEffect(() => {
    if (issueId || typeId === "") return;
    send(`/api/types/${typeId}`, "GET")
      .then((data) => setIssues(data.issues))
      .catch((e: Error) => setError(e.message));
  }, [issueId, typeId]);

  const sortedTypes = [...types].sort(
    (a, b) => a.issuer.localeCompare(b.issuer) || a.title.localeCompare(b.title),
  );

  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby="add-item-title"
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog itself, not on its content.
        if (e.target === dialog.current) dialog.current.close();
      }}
    >
      <div className="modal-head">
        <h2 id="add-item-title">Add an Item</h2>
        <button type="button" className="secondary icon-button" aria-label="Close" onClick={() => dialog.current?.close()}>
          ×
        </button>
      </div>

      {given && (
        <p className="hint">
          A coin of {given.type.issuer} {given.type.title}, {issueLabel(given.issue)}.
        </p>
      )}

      {!issueId && (
        <div className="field-row">
          <label className="field">
            <span>Type</span>
            <select
              value={typeId}
              onChange={(e) => {
                setTypeId(e.target.value);
                setIssues([]);
                setChosenIssueId("");
              }}
            >
              <option value="">Choose…</option>
              {sortedTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.issuer}: {type.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Issue</span>
            <select
              value={chosenIssueId}
              onChange={(e) => setChosenIssueId(e.target.value)}
              disabled={typeId === ""}
            >
              <option value="">Choose…</option>
              {issues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  {issueLabel(issue)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {!issueId && typeId !== "" && issues.length === 0 && (
        <p className="hint small">
          This Type has no Issues yet. Add one on its <Link href={`/catalogue/types/${typeId}`}>catalogue page</Link>.
        </p>
      )}
      {!issueId && (
        <p className="hint small">
          Not in the catalogue yet? <Link href="/catalogue/numista">Import it from Numista</Link> or{" "}
          <Link href="/catalogue/types/new">add a Type</Link> first.
        </p>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {chosenIssueId !== "" && (
        <ItemForm
          key={chosenIssueId}
          issueId={chosenIssueId}
          submitLabel="Add Item"
          onSaved={onAdded}
          onCancel={() => dialog.current?.close()}
        />
      )}
    </dialog>
  );
}
