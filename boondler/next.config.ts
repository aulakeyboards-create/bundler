import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  eslint: {
    // Speed up build by skipping ESLint during production builds
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
