import path from 'path';
import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

export default function nextConfig(phase: string): NextConfig {
  return {
    reactStrictMode: true,
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    transpilePackages: ['@nix/database', '@nix/ui'],
    serverExternalPackages: ['web-push'],
    outputFileTracingRoot: path.join(__dirname, '../..'),
  };
}
