import { canWrite, changed, markUnreachable, OFFLINE_WRITE, read } from "@/offline/connection";

/**
 * Calls the app's own API from the browser and returns its JSON, or throws its error message.
 * A GET is answered from the saved copy while the app can't be reached (see src/offline/). Any
 * other method needs the connection: offline it's refused, never queued.
 */
export async function send(url: string, method: string, body?: unknown) {
  if (method === "GET") {
    const { status, body: data } = await read(url);
    if (status >= 400) throw new Error(data.error ?? `Request failed (${status})`);
    return data;
  }
  if (!canWrite()) throw new Error(OFFLINE_WRITE);
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    markUnreachable();
    throw new Error("Couldn’t reach CoinCollector, so nothing was changed.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  changed();
  return data;
}
