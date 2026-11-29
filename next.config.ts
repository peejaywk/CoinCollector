import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces a self-contained server for the container image.
  output: "standalone",
  // Kept as real packages in the standalone node_modules (not bundled), so the migration
  // command, `node src/db/migrate.ts`, can import them in the production image.
  serverExternalPackages: ["drizzle-orm", "postgres"],
  // Traced for every route, so they stay in the standalone output whichever routes exist.
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/drizzle-orm/migrator.js",
      "./node_modules/drizzle-orm/postgres-js/migrator.js",
    ],
  },
};

export default nextConfig;
