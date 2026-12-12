import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const siteUrl = "https://oscillation.uk"
const formerHosts = ["oscillation.fly.dev", "www.oscillation.uk"]

const formerHostRedirects = formerHosts.map(host => ({
  source: "/:path((?!api/|_next/).*)",
  has: [{ type: "host", value: host }],
  destination: `${siteUrl}/:path`,
  permanent: true,
}))

const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  outputFileTracingIncludes: { "/api/trpc/*": ["./db/*.osm.json.gz"] },
  output: "standalone",
  redirects: async () => [
    ...formerHostRedirects,
    { source: "/codebase-evolution-stats.html", destination: "/evolution", permanent: true },
  ],
  images: {
    unoptimized: true,
  },
  outputFileTracingRoot: __dirname,
  transpilePackages: ["leaflet", "react-leaflet", "proj4leaflet"],
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  turbopack: {
    root: __dirname,
  },
}

export default nextConfig
