import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactCompiler: true,
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/dashboard", destination: "/ranking", permanent: false },
      { source: "/atlas", destination: "/ranking", permanent: false },
    ];
  },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
};

export default nextConfig;
