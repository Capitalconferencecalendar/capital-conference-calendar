import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/legal/**": ["./legal/drafts/*.md"],
    "/account/**": ["./legal/drafts/*.md"],
  },
};

export default nextConfig;
