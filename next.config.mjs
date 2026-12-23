/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  reactStrictMode: false,
  images: { unoptimized: true },
  devIndicators: false,
  agentRules: false, // do not regenerate AGENTS.md; project context lives in CLAUDE.md
  experimental: { agentUpgrade: false },
};
export default nextConfig;
