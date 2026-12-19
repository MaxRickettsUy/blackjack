import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// The release version from package.json, shown in the lobby's footer.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// On staging (non-production Railway environment, branch, or staging service), show the short commit SHA beside the version.
function stagingCommit(): string | null {
  const env = (process.env.RAILWAY_ENVIRONMENT_NAME ?? process.env.RAILWAY_ENVIRONMENT ?? '').toLowerCase();
  const branch = (process.env.RAILWAY_GIT_BRANCH ?? '').toLowerCase();
  const service = (process.env.RAILWAY_SERVICE_NAME ?? '').toLowerCase();
  const isStaging =
    (env !== '' && env !== 'production') ||
    (branch !== '' && branch !== 'production') ||
    service.includes('staging');
  if (!isStaging) return null;
  const fromEnv = process.env.RAILWAY_GIT_COMMIT_SHA?.trim();
  if (fromEnv) return fromEnv.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
}

export default defineConfig({
  plugins: [preact()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(stagingCommit()),
  },
  // The 3D Shoveltoss pit (src/components/shoveltoss/pitScene.ts) is three.js in a file of its own,
  // about 580 kB (150 kB compressed), fetched only when a 3D pit is shown: big on purpose.
  build: { chunkSizeWarningLimit: 650 },
});
