"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { GRADES } from "@/collection/grades";
import { send } from "@/lib/send";
import { read } from "@/offline/connection";
import { useConnection, Writes } from "@/offline/connection-ui";
import { issueLabel, type CatalogueType, type Issue } from "../../catalogue/labels";
import { progressLabel, standingLabel, type Gap, type Goal, type GoalIssue } from "../labels";

/** One Goal: its progress, its Gaps, every Issue in it, and the forms to change it. */
export function GoalView({ id }: { id: string }) {
  const router = useRouter();
  const [goal, setGoal] = useState<Goal | null>(null);
  const [issues, setIssues] = useState<GoalIssue[]>([]);
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [missing, setMissing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const { online } = useConnection();
  const refresh = useCallback(async () => {
    try {
      const response = await read(`/api/goals/${id}`);
      if (response.status === 404) return setMissing(true);
      if (response.status >= 400) throw new Error(response.body.error ?? `Request failed (${response.status})`);
      const data = response.body;
      setGoal(data.goal);
      setIssues(data.issues);
      setGaps(data.gaps);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from the API
    void refresh();
  }, [refresh]);

  async function change(run: () => Promise<unknown>) {
    setError(null);
    setNote(null);
    try {
      await run();
      await refresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (await change(() => send(`/api/goals/${id}`, "PATCH", { name: newName }))) setRenaming(false);
  }

  async function setMinimumGrade(minimumGrade: string) {
    await change(() => send(`/api/goals/${id}`, "PATCH", { minimumGrade: minimumGrade || null }));
  }

  async function removeIssue(entry: GoalIssue) {
    await change(() => send(`/api/goals/${id}/issues/${entry.issue.id}`, "DELETE"));
  }

  async function deleteGoal() {
    if (!goal) return;
    if (!window.confirm(`Delete the Goal “${goal.name}”? Your Items aren’t affected.`)) return;
    try {
      await send(`/api/goals/${id}`, "DELETE");
      router.push("/goals");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (missing) {
    return (
      <>
        <h1>Goal not found</h1>
        <p>
          <Link href="/goals">Back to Goals</Link>
        </p>
      </>
    );
  }
  if (!goal) return error ? <p className="error">{error}</p> : <p className="hint">Loading…</p>;

  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumbs">
        <Link href="/goals">Goals</Link>
      </nav>
      {renaming ? (
        <form onSubmit={rename} className="row">
          <label htmlFor="goal-name" className="visually-hidden">
            New name
          </label>
          <input
            id="goal-name"
            className="grow"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={100}
            required
            autoFocus
          />
          <Writes>
            <button type="submit">Save</button>
          </Writes>
          <button type="button" className="secondary" onClick={() => setRenaming(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="row">
          <h1 className="grow">{goal.name}</h1>
          <Writes>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setNewName(goal.name);
                setRenaming(true);
              }}
            >
              Rename
            </button>
            <button type="button" className="danger" onClick={deleteGoal}>
              Delete Goal
            </button>
          </Writes>
        </div>
      )}

      <div className="row">
        <progress value={goal.progress.filled} max={Math.max(goal.progress.total, 1)} aria-label="Progress" />
        <span>{progressLabel(goal)}</span>
        <label className="row small">
          <span className="hint">Minimum grade</span>
          <select
            value={goal.minimumGrade ?? ""}
            onChange={(e) => setMinimumGrade(e.target.value)}
            disabled={!online}
            title={online ? undefined : "Needs a connection"}
          >
            <option value="">None (any Grade)</option>
            {GRADES.map((grade) => (
              <option key={grade} value={grade}>
                {grade}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {note && <p role="status">{note}</p>}

      <h2>Gaps</h2>
      {issues.length === 0 ? (
        <p className="hint">This Goal has no Issues yet. Add some below.</p>
      ) : gaps.length === 0 ? (
        <p>No Gaps: every Issue in this Goal is filled.</p>
      ) : (
        <IssueList entries={gaps} linked={online} />
      )}

      <h2>Add Issues</h2>
      {online ? (
        <AddIssues
          onAdd={async (addition) => {
            let added = 0;
            const ok = await change(async () => {
              added = (await send(`/api/goals/${id}/issues`, "POST", addition)).added;
            });
            if (ok) setNote(added === 1 ? "Added 1 Issue." : `Added ${added} Issues.`);
          }}
        />
      ) : (
        <p className="hint">Adding Issues needs a connection.</p>
      )}

      <h2>Every Issue in this Goal</h2>
      {issues.length === 0 ? (
        <p className="hint">None yet.</p>
      ) : (
        <IssueList entries={issues} linked={online} onRemove={removeIssue} />
      )}
    </>
  );
}

/**
 * Issues with their standing in the Goal, each linking to its Type in the catalogue. The catalogue's
 * Type pages aren't saved for offline use, so offline (`linked` false) they're plain text.
 */
function IssueList({
  entries,
  linked,
  onRemove,
}: {
  entries: GoalIssue[];
  linked: boolean;
  onRemove?: (entry: GoalIssue) => void;
}) {
  return (
    <ul className="list">
      {entries.map((entry) => {
        const label = (
          <>
            {entry.issue.type.title}, {issueLabel(entry.issue)}
            <span className={`small block ${entry.gap === null ? "hint" : "error"}`}>
              {entry.issue.type.issuer} · {standingLabel(entry)}
            </span>
          </>
        );
        return (
          <li key={entry.issue.id} className="row">
            {linked ? (
              <Link href={`/catalogue/types/${entry.issue.type.id}`} className="grow link-row">
                {label}
              </Link>
            ) : (
              <span className="grow link-row">{label}</span>
            )}
            {onRemove && (
              <Writes>
                <button type="button" className="secondary" onClick={() => onRemove(entry)}>
                  Remove
                </button>
              </Writes>
            )}
          </li>
        );
      })}
    </ul>
  );
}

type Addition = { issueId: string } | { typeId: string; yearFrom: number | null; yearTo: number | null };

/** Pick a Type, then add all its Issues (optionally within a year range) or a single one. */
function AddIssues({ onAdd }: { onAdd: (addition: Addition) => Promise<void> }) {
  const [types, setTypes] = useState<CatalogueType[]>([]);
  const [typeId, setTypeId] = useState("");
  const [typeIssues, setTypeIssues] = useState<Issue[]>([]);
  const [issueId, setIssueId] = useState("");
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");

  useEffect(() => {
    void send("/api/types", "GET").then((data) => setTypes(data.types));
  }, []);

  useEffect(() => {
    if (!typeId) return;
    void send(`/api/types/${typeId}`, "GET").then((data) => setTypeIssues(data.issues));
  }, [typeId]);

  const year = (value: string) => (value.trim() === "" ? null : Number(value));

  return (
    <div className="form">
      <label className="field">
        <span>Type</span>
        <select
          value={typeId}
          onChange={(e) => {
            setTypeId(e.target.value);
            setTypeIssues([]);
            setIssueId("");
          }}
        >
          <option value="">Choose a Type…</option>
          {types.map((type) => (
            <option key={type.id} value={type.id}>
              {type.issuer}: {type.title}
            </option>
          ))}
        </select>
      </label>
      {typeId && (
        <>
          <form
            className="field-row"
            onSubmit={(e) => {
              e.preventDefault();
              void onAdd({ typeId, yearFrom: year(yearFrom), yearTo: year(yearTo) });
            }}
          >
            <label className="field">
              <span>From year (optional)</span>
              <input type="number" value={yearFrom} onChange={(e) => setYearFrom(e.target.value)} />
            </label>
            <label className="field">
              <span>To year (optional)</span>
              <input type="number" value={yearTo} onChange={(e) => setYearTo(e.target.value)} />
            </label>
            <button type="submit">Add all its Issues</button>
          </form>
          <form
            className="field-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (issueId) void onAdd({ issueId });
            }}
          >
            <label className="field">
              <span>Or one Issue</span>
              <select value={issueId} onChange={(e) => setIssueId(e.target.value)} required>
                <option value="">Choose an Issue…</option>
                {typeIssues.map((issue) => (
                  <option key={issue.id} value={issue.id}>
                    {issueLabel(issue)}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Add this Issue</button>
          </form>
        </>
      )}
    </div>
  );
}
