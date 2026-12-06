import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Required for Docker deployment — generates a standalone build
  // that includes only the files needed to run the app
  output: "standalone",
  // Phase 40.7: shared UI package is source only, so Next compiles it
  transpilePackages: ["@tempo/ui"],
  // Monorepo: trace dependencies from the workspace root so pnpm's
  // hoisted/symlinked node_modules are included in the standalone output
  outputFileTracingRoot: path.join(__dirname, "../.."),
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
