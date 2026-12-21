const cloud = !!process.env.BLOB_STORE_ID && !process.env.DATABASE_URL;
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: process.env.DPS_PACK === "1" ? "standalone" : undefined,
  ...(cloud
    ? {
        serverExternalPackages: ["@studio/db"],
        outputFileTracingIncludes: {
          "/*": ["./prisma/blank.sqlite", "./node_modules/@studio/db/**/*"],
        },
      }
    : {}),
  experimental: { cpus: 3 },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
        ],
      },
    ];
  },
};
export default nextConfig;
