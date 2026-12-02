import path from 'path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@nix/database', '@nix/ui'],
  outputFileTracingRoot: path.join(__dirname, '../..'),
};

export default nextConfig;
