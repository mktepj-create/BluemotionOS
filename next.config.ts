import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://login.microsoftonline.com",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // Imagem Docker define NEXT_OUTPUT=standalone (servidor enxuto); plataformas que rodam `npm start` usam o modo padrão.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  poweredByHeader: false,
  serverExternalPackages: ["pdfkit", "pg", "pg-boss", "@node-rs/argon2", "pino"],
  // O leitor de Excel roda numa thread isolada a partir deste arquivo; o build precisa copiá-lo (e a biblioteca).
  outputFileTracingIncludes: { "/**/*": ["./src/server/imports/xlsx-worker.cjs", "./node_modules/xlsx/**/*"] },
  experimental: { serverActions: { bodySizeLimit: "11mb" } }, // planilhas de até 10 MB
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
