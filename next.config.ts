import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The talent pages read their data files from disk, so make sure they're deployed
  // (and the encyclopedia pages theirs, lib/encyclopedia.ts)
  outputFileTracingIncludes: {
    "/*": ["./lib/talent-data/**/*"],
    "/encyclopedia/**": ["./data/encyclopedia/**/*"],
    "/api/search": ["./data/encyclopedia/**/*"],
  },
};

export default nextConfig;