import path from "node:path";
import type { NextConfig } from "next";

const repoRoot = path.join(__dirname, "../..");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Monorepo: server code imports ../../packages/* through tsconfig aliases.
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  // Keep ffmpeg-static as a runtime require so it resolves its own binary path.
  serverExternalPackages: ["ffmpeg-static"],
  // Vercel functions have no system ffmpeg or fonts: ship the binary and the pre-rendered AI label images.
  outputFileTracingIncludes: {
    "/**": [
      "../../node_modules/.pnpm/ffmpeg-static@*/node_modules/ffmpeg-static/ffmpeg",
      "../../packages/generation/assets/labels/*.png",
    ],
  },
};

export default nextConfig;
