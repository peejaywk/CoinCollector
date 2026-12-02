import { randomUUID } from "node:crypto";
import type { NextConfig } from "next";

// One id per build, inlined into the client code. The page registers the service worker as
// /sw.js?v=<id>, so each release installs a fresh worker that keeps that release's pages and
// assets, and drops the previous release's.
const buildId = randomUUID();

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
  // Produces a self-contained server for the container image.
  output: "standalone",
  experimental: {
    // The proxy (src/proxy.ts) reads at most this much of a request body, and cuts off the rest.
    // Item photos are up to 10 MB (MAX_PHOTO_BYTES), plus their multipart wrapping.
    proxyClientMaxBodySize: "11mb",
  },
  // Kept as real packages in the standalone node_modules (not bundled), so the migration
  // command, `node src/db/migrate.ts`, can import them in the production image. prom-client keeps
  // its default metrics (process, Node.js) as module state, which bundling would duplicate.
  serverExternalPackages: ["drizzle-orm", "postgres", "prom-client"],
  // Traced for every route, so they stay in the standalone output whichever routes exist.
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/drizzle-orm/migrator.js",
      "./node_modules/drizzle-orm/postgres-js/migrator.js",
    ],
  },
};

export default nextConfig;
