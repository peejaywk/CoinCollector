"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Location = { id: string; name: string };

async function send(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data;
}

export function LocationsManager() {
  const [locations, setLocations] = useState<Location[] | null>(null);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await send("/api/locations", "GET");
      setLocations(data.locations);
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
      await send("/api/locations", "POST", { name: newName });
      setNewName("");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function rename(event: FormEvent, id: string) {
    event.preventDefault();
    setError(null);
    try {
      await send(`/api/locations/${id}`, "PATCH", { name: editName });
      setEditingId(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section>
      <form onSubmit={create} className="row">
        <label htmlFor="new-location" className="visually-hidden">
          New Location name
        </label>
        <input
          id="new-location"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New Location, e.g. Album 2"
          maxLength={100}
          required
        />
        <button type="submit">Add</button>
      </form>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {locations === null ? (
        <p className="hint">Loading…</p>
      ) : locations.length === 0 ? (
        <p className="hint">No Locations yet.</p>
      ) : (
        <ul className="list">
          {locations.map((location) =>
            editingId === location.id ? (
              <li key={location.id}>
                <form onSubmit={(e) => rename(e, location.id)} className="row">
                  <label htmlFor={`rename-${location.id}`} className="visually-hidden">
                    New name for {location.name}
                  </label>
                  <input
                    id={`rename-${location.id}`}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={100}
                    required
                    autoFocus
                  />
                  <button type="submit">Save</button>
                  <button type="button" className="secondary" onClick={() => setEditingId(null)}>
                    Cancel
                  </button>
                </form>
              </li>
            ) : (
              <li key={location.id} className="row">
                <span className="grow">{location.name}</span>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setEditingId(location.id);
                    setEditName(location.name);
                    setError(null);
                  }}
                >
                  Rename
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
