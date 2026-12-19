import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@civicpulse/shared'],
  devIndicators: false,
  images: {
    unoptimized: true,
  },
  async rewrites() {
    const apiTarget = process.env.INTERNAL_API_URL ?? 'http://127.0.0.1:4000';
    return [
      {
        source: '/api/:path*',
        destination: `${apiTarget}/api/:path*`,
      },
      {
        source: '/health',
        destination: `${apiTarget}/health`,
      },
    ];
  },
};

export default nextConfig;
