"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { send } from "@/lib/send";
import { Writes } from "@/offline/connection-ui";

type Location = { id: string; name: string; itemCount: number };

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

  async function remove(location: Location) {
    if (!window.confirm(`Delete the Location “${location.name}”?`)) return;
    setError(null);
    try {
      await send(`/api/locations/${location.id}`, "DELETE");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section>
      <form onSubmit={create} className="row">
        <Writes>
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
        </Writes>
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
                  <Writes>
                    <button type="submit">Save</button>
                  </Writes>
                  <button type="button" className="secondary" onClick={() => setEditingId(null)}>
                    Cancel
                  </button>
                </form>
              </li>
            ) : (
              <li key={location.id} className="row">
                <Link href={`/locations/${location.id}`} className="grow link-row">
                  {location.name}
                  <span className="hint small block">
                    {location.itemCount} {location.itemCount === 1 ? "Item" : "Items"}
                  </span>
                </Link>
                <Writes>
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
                  <button type="button" className="secondary" onClick={() => remove(location)}>
                    Delete
                  </button>
                </Writes>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
