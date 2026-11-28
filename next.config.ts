import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces a self-contained server for the container image.
  output: "standalone",
};

export default nextConfig;
