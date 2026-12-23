import type { NextConfig } from 'next';

/** The live site reads the real API for everything. The build stops here if it wouldn't. */
const live = process.env.NEXA_ENV === 'production' || process.env.VERCEL_ENV === 'production';
if (live && (process.env.USE_MOCKS !== 'false' || !process.env.API_URL?.startsWith('https://')))
  throw new Error('The live site needs USE_MOCKS=false and an https API_URL.');

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@nexa/api-contract', '@nexa/config', '@nexa/mocks', '@nexa/ui'],
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    // Mock images come from picsum (it redirects to fastly.picsum.photos). Add the real
    // CDN host here when the API is live.
    remotePatterns: [
      { protocol: 'https', hostname: 'picsum.photos' },
      { protocol: 'https', hostname: 'fastly.picsum.photos' },
    ],
    formats: ['image/avif', 'image/webp'],
    // Local measurement only, where the optimizer can't reach image hosts (sandbox DNS):
    // NEXT_IMAGES_UNOPTIMIZED=1 serves originals. Never set this on Vercel.
    unoptimized: process.env.NEXT_IMAGES_UNOPTIMIZED === '1',
  },
  async rewrites() {
    // nexahub.app/@username → the profile page (the canonical URL keeps the @ form).
    return [{ source: '/@:username', destination: '/profile/:username' }];
  },
};

export default nextConfig;
