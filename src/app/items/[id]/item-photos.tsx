"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { send } from "@/lib/send";
import { useConnection, Writes } from "@/offline/connection-ui";

type Photo = { id: string; contentType: string; sizeBytes: number; createdAt: string; url: string; urlExpiresAt: string };

/** What the API accepts. Asking for just these makes phones convert HEIC camera photos to JPEG. */
const ACCEPT = "image/jpeg,image/png,image/webp";

/**
 * An Item's photos: shown through short-lived signed URLs, uploaded from the camera or a file.
 * They aren't saved for offline use (ADR 0009): their URLs run out after a few minutes.
 */
export function ItemPhotos({ itemId }: { itemId: string }) {
  const { online } = useConnection();
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setPhotos((await send(`/api/items/${itemId}/photos`, "GET")).photos);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [itemId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from the API
    if (online) void refresh();
  }, [refresh, online]);

  // Signed URLs are short-lived: fetch fresh ones before they run out, so the page can stay open.
  useEffect(() => {
    if (!photos?.length || !online) return;
    const soonest = Math.min(...photos.map((photo) => new Date(photo.urlExpiresAt).getTime()));
    const timer = setTimeout(() => void refresh(), Math.max(soonest - Date.now() - 30_000, 5_000));
    return () => clearTimeout(timer);
  }, [photos, refresh, online]);

  async function upload(input: HTMLInputElement | null) {
    const chosen = input?.files ? [...input.files] : [];
    if (chosen.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const photo of chosen) {
        const form = new FormData();
        form.set("photo", photo);
        const response = await fetch(`/api/items/${itemId}/photos`, { method: "POST", body: form });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(`${photo.name}: ${data.error ?? `upload failed (${response.status})`}`);
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (input) input.value = "";
      setBusy(false);
      await refresh();
    }
  }

  async function remove(photo: Photo) {
    if (!window.confirm("Delete this photo? This can’t be undone.")) return;
    try {
      await send(`/api/items/${itemId}/photos/${photo.id}`, "DELETE");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section aria-labelledby="photos-heading">
      <h2 id="photos-heading">Photos</h2>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!online ? (
        <p className="hint">Photos need a connection.</p>
      ) : photos === null ? (
        !error && <p className="hint">Loading…</p>
      ) : photos.length === 0 ? (
        <p className="hint">No photos yet.</p>
      ) : (
        <ul className="item-photos">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <a href={photo.url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- signed URLs to a private bucket, not optimisable */}
                <img src={photo.url} alt={`Photo ${index + 1} of this Item`} loading="lazy" />
              </a>
              <Writes>
                <button type="button" className="danger small" onClick={() => void remove(photo)}>
                  Delete
                </button>
              </Writes>
            </li>
          ))}
        </ul>
      )}
      <Writes>
        <div className="row">
          <input
            ref={camera}
            type="file"
            accept={ACCEPT}
            capture="environment"
            className="visually-hidden"
            aria-label="Take a photo"
            onChange={() => void upload(camera.current)}
          />
          <input
            ref={file}
            type="file"
            accept={ACCEPT}
            multiple
            className="visually-hidden"
            aria-label="Choose photo files"
            onChange={() => void upload(file.current)}
          />
          <button type="button" className="secondary" disabled={busy} onClick={() => camera.current?.click()}>
            Take a photo
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => file.current?.click()}>
            Choose files
          </button>
          {busy && <span className="hint">Uploading…</span>}
        </div>
      </Writes>
      <p className="hint small">JPEG, PNG or WebP, up to 10 MB each.</p>
    </section>
  );
}
