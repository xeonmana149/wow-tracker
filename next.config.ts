import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The talent pages read their data files from disk, so make sure they're deployed
  // (and the encyclopedia pages theirs, lib/encyclopedia.ts)
  outputFileTracingIncludes: {
    "/*": ["./lib/talent-data/**/*"],
    "/encyclopedia/**": ["./data/encyclopedia/**/*"],
    "/api/search": ["./data/encyclopedia/**/*"],
  },
  // Raid Prep is gone (2026-12-27): old bookmarks go to the planner
  redirects: async () => [{ source: "/raids", destination: "/planner", permanent: false }],
};

export default nextConfig;