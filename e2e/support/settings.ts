// Shared by the Cloudflare Access stand-in and the browser tests. Made-up values.
export const PORTS = {
  /** The stand-in for Cloudflare's edge: the address the browser uses. */
  standIn: 3000,
  /** The app itself, reachable only through the stand-in. */
  app: 3100,
  /** The app's internal port (health and metrics), unused here but kept off the default. */
  internal: 3101,
  /** Serves the stand-in's signing keys over HTTPS, as a Cloudflare team domain does. */
  keys: 3443,
} as const;

export const ACCESS = {
  audience: "e2e-audience",
  email: "collector@example.com",
  /** The cookie Cloudflare Access keeps its session in. */
  cookie: "CF_Authorization",
} as const;

export const BASE_URL = `http://localhost:${PORTS.standIn}`;
