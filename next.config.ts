import type { NextConfig } from "next";

// cacheComponents is left off on purpose: every page shows live plant data.
const nextConfig: NextConfig = {
  // Dev only: lets the dev server be opened from the LAN address.
  allowedDevOrigins: ["192.168.1.200",'172.17.240.1'],
  // The transfer card PDF reads its font files at run time (services/transfer-card-pdf.tsx).
  outputFileTracingIncludes: { "/**": ["./assets/fonts/*.ttf"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
