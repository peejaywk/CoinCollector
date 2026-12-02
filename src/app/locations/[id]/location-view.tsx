"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { send } from "@/lib/send";
import { Writes } from "@/offline/connection-ui";
import { read } from "@/offline/connection";
import { ItemList } from "../../items/item-list";
import type { Item } from "../../items/labels";

type Location = { id: string; name: string; itemCount: number };

/** One Location and every Item kept there. */
export function LocationView({ id }: { id: string }) {
  const router = useRouter();
  const [location, setLocation] = useState<Location | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await read(`/api/locations/${id}`);
      if (response.status === 404) return setMissing(true);
      if (response.status >= 400) throw new Error(response.body.error ?? `Request failed (${response.status})`);
      const data = response.body;
      setLocation(data.location);
      setItems(data.items);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from the API
    void refresh();
  }, [refresh]);

  async function deleteLocation() {
    if (!location) return;
    if (!window.confirm(`Delete the Location “${location.name}”?`)) return;
    try {
      await send(`/api/locations/${location.id}`, "DELETE");
      router.push("/locations");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (missing) {
    return (
      <>
        <h1>Location not found</h1>
        <p>
          <Link href="/locations">Back to Locations</Link>
        </p>
      </>
    );
  }
  if (!location) return error ? <p className="error">{error}</p> : <p className="hint">Loading…</p>;

  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumbs">
        <Link href="/locations">Locations</Link>
      </nav>
      <div className="row">
        <h1 className="grow">{location.name}</h1>
        <Writes>
          <button type="button" className="danger" onClick={deleteLocation}>
            Delete Location
          </button>
        </Writes>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <ItemList items={items} empty="No Items are kept here." />
    </>
  );
}
