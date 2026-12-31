import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // AGENTS.md belongs to the code factory: keep `next dev` from writing its own blocks into it.
  agentRules: false,
  // No other site may show Ramble in a frame and trick a click onto its buttons.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    },
  ],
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
