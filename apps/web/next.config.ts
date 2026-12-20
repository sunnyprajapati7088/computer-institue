import path from "node:path";
import type { NextConfig } from "next";

/**
 * Repo root. @vc/shared is linked from ../../packages/shared (file: dependency), which Turbopack only
 * resolves when it is inside the project root. Keep both roots equal (Next warns otherwise).
 */
const REPO_ROOT = path.join(__dirname, "..", "..");

const isDev = process.env.NODE_ENV === "development";
const API_URL = (process.env.API_URL ?? "http://localhost:4000").replace(/\/+$/, "");

/**
 * Content Security Policy (no nonces, so pages stay statically prerendered).
 * Next.js needs inline scripts/styles; dev mode also needs eval + websocket for HMR.
 * The API is reached same-origin through the /api rewrite, so connect-src stays 'self'.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "frame-src https://www.google.com https://maps.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  // Ignored by browsers over plain http (local), honoured on the HTTPS host.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Optional separate build folder (e.g. a check build while `next start` serves .next). Default: .next
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  outputFileTracingRoot: REPO_ROOT,
  reactStrictMode: true,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
  },
  async rewrites() {
    // Browser always talks same-origin (/api/...) so httpOnly session cookies just work.
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    root: REPO_ROOT,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
