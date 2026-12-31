import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // AGENTS.md belongs to the code factory: keep `next dev` from writing its own blocks into it.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // `src/proxy.ts` buffers each request body and cuts it at this size (10 MB
    // by default), which would cut a ramble's audio. The handlers cap audio at
    // `maxAudioBytes` (100 MB). The extra 1 MB keeps an upload over the cap
    // longer than the cap after the cut, so it is still refused as too large.
    proxyClientMaxBodySize: "101mb",
  },
};

export default nextConfig;
