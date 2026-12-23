import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@civicly/shared'],
  devIndicators: false,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
