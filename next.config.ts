import type { NextConfig } from "next";

/**
 * Static export for Cloudflare Pages: every route is prerendered to HTML at build time and the
 * app runs client-side. Redirects and cache headers live in public/_redirects and public/_headers,
 * which Cloudflare Pages reads (Next.js redirects/headers aren't available in a static export).
 */
const nextConfig: NextConfig = {
  output: "export",
  // /daily/usa → out/daily/usa/index.html, which any static host serves without rewrites.
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
};

export default nextConfig;
