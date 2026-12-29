import type { NextConfig } from "next";

const config: NextConfig = {
  async redirects() {
    return ["/locations", "/devices"].map((source) => ({ source, destination: "/stores", permanent: false }));
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Permissions-Policy", value: "camera=(self), microphone=()" },
          // The browser may only send data to this site. It also blocks MediaPipe's usage reports to Google.
          { key: "Content-Security-Policy", value: "connect-src 'self'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
      {
        // 25 MB that rarely changes, so devices keep it for a day.
        source: "/face/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default config;
