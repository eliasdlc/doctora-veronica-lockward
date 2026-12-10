import type { NextConfig } from "next";

// The site is one static page. On Cloudflare it ships as a static export
// served by a Worker's static assets (`npm run build:cf`, see wrangler.jsonc).
// The Vercel build stays untouched until the DNS cutover.
const isCloudflare = process.env.DEPLOY_TARGET === "cloudflare";

const nextConfig: NextConfig = isCloudflare
  ? {
      output: "export",
      // No paid image service on Workers: images are served as committed.
      images: { unoptimized: true },
    }
  : {};

export default nextConfig;
