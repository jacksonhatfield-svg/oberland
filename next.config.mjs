import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';

/** Content hash and size of every world file. The hash goes into its URL, so hosts can cache it for good and an updated file still arrives. */
function assetManifest() {
  const out = {};
  for (const dir of ['data', 'models', 'life', 'art']) for (const name of readdirSync(`public/${dir}`)) {
    const file = `public/${dir}/${name}`; if (!statSync(file).isFile()) continue;
    const bytes = readFileSync(file); out[`/${dir}/${name}`] = [createHash('sha256').update(bytes).digest('hex').slice(0, 10), bytes.length];
  }
  return JSON.stringify(out);
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  reactStrictMode: false,
  images: { unoptimized: true },
  devIndicators: false,
  env: { OBERLAND_ASSETS: assetManifest() },
};
export default nextConfig;
