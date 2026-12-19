import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@civicpulse/shared'],
  devIndicators: false,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
