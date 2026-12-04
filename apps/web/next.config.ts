import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactCompiler: true,
  poweredByHeader: false,
  experimental: {
    viewTransition: true,
  },
};

export default nextConfig;
