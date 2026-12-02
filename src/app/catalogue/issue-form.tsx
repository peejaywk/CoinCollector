"use client";

import { useState, type FormEvent } from "react";
import { send } from "@/lib/send";
import { Writes } from "@/offline/connection-ui";
import type { Issue } from "./labels";

const toNumber = (value: string) => (value.trim() === "" ? null : Number(value));
const toText = (value: number | string | null) => (value === null ? "" : String(value));

/** Adds an Issue to a Type, or edits one. A dated Issue has a year, an undated one a year range. */
export function IssueForm({
  typeId,
  issue,
  submitLabel,
  onSaved,
  onCancel,
}: {
  typeId: string;
  issue?: Issue;
  submitLabel: string;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const [dated, setDated] = useState(issue ? issue.dated : true);
  const [year, setYear] = useState(toText(issue?.year ?? null));
  const [yearFrom, setYearFrom] = useState(toText(issue?.yearFrom ?? null));
  const [yearTo, setYearTo] = useState(toText(issue?.yearTo ?? null));
  const [mintMark, setMintMark] = useState(toText(issue?.mintMark ?? null));
  const [mintage, setMintage] = useState(toText(issue?.mintage ?? null));
  const [comment, setComment] = useState(toText(issue?.comment ?? null));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const idPrefix = issue ? `issue-${issue.id}` : "new-issue";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const dating = dated ? { year: toNumber(year) } : { yearFrom: toNumber(yearFrom), yearTo: toNumber(yearTo) };
    const body = { ...dating, mintMark, mintage: toNumber(mintage), comment };
    try {
      if (issue) await send(`/api/issues/${issue.id}`, "PATCH", body);
      else await send(`/api/types/${typeId}/issues`, "POST", body);
      if (!issue) {
        setYear("");
        setYearFrom("");
        setYearTo("");
        setMintMark("");
        setMintage("");
        setComment("");
      }
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="form">
      <fieldset className="row choice">
        <legend className="visually-hidden">Dated or undated</legend>
        <label>
          <input type="radio" name={`${idPrefix}-dating`} checked={dated} onChange={() => setDated(true)} /> Dated
        </label>
        <label>
          <input type="radio" name={`${idPrefix}-dating`} checked={!dated} onChange={() => setDated(false)} /> Undated
        </label>
      </fieldset>
      {dated ? (
        <label className="field">
          <span>Year</span>
          <input type="number" step={1} value={year} onChange={(e) => setYear(e.target.value)} required />
        </label>
      ) : (
        <div className="field-row">
          <label className="field">
            <span>Struck from</span>
            <input type="number" step={1} value={yearFrom} onChange={(e) => setYearFrom(e.target.value)} required />
          </label>
          <label className="field">
            <span>to</span>
            <input type="number" step={1} value={yearTo} onChange={(e) => setYearTo(e.target.value)} required />
          </label>
        </div>
      )}
      <div className="field-row">
        <label className="field">
          <span>Mint mark</span>
          <input value={mintMark} onChange={(e) => setMintMark(e.target.value)} maxLength={20} />
        </label>
        <label className="field">
          <span>Mintage</span>
          <input type="number" step={1} min={0} value={mintage} onChange={(e) => setMintage(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>Comment</span>
        <input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} />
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
