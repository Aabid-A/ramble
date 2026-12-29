import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // AGENTS.md belongs to the code factory: keep `next dev` from writing its own blocks into it.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // `src/proxy.ts` buffers each request body and silently cuts it at 10 MB by
    // default, which a few minutes of a Ramble's audio passes.
    proxyClientMaxBodySize: "500mb",
  },
};

export default nextConfig;
