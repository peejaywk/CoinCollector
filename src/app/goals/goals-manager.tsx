"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { GRADES } from "@/collection/grades";
import { send } from "@/lib/send";
import { Writes } from "@/offline/connection-ui";
import { progressLabel, type Goal } from "./labels";

/** Every Goal with its progress, and a form to create one. */
export function GoalsManager() {
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [name, setName] = useState("");
  const [minimumGrade, setMinimumGrade] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await send("/api/goals", "GET");
      setGoals(data.goals);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from the API
    void refresh();
  }, [refresh]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await send("/api/goals", "POST", { name, minimumGrade: minimumGrade || null });
      setName("");
      setMinimumGrade("");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section>
      <form onSubmit={create} className="row">
        <Writes>
          <label htmlFor="new-goal" className="visually-hidden">
            New Goal name
          </label>
          <input
            id="new-goal"
            className="grow"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New Goal, e.g. UK pennies 1900–1970"
            maxLength={100}
            required
          />
          <label htmlFor="new-goal-grade" className="visually-hidden">
            Minimum grade
          </label>
          <select id="new-goal-grade" value={minimumGrade} onChange={(e) => setMinimumGrade(e.target.value)}>
            <option value="">Any Grade</option>
            {GRADES.map((grade) => (
              <option key={grade} value={grade}>
                {grade} or better
              </option>
            ))}
          </select>
          <button type="submit">Add</button>
        </Writes>
      </form>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {goals === null ? (
        <p className="hint">Loading…</p>
      ) : goals.length === 0 ? (
        <p className="hint">No Goals yet.</p>
      ) : (
        <ul className="list">
          {goals.map((goal) => (
            <li key={goal.id}>
              <Link href={`/goals/${goal.id}`} className="link-row">
                {goal.name}
                <span className="hint small block">
                  {progressLabel(goal)}
                  {goal.minimumGrade ? ` · ${goal.minimumGrade} or better` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
