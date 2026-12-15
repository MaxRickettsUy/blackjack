import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// The release version from package.json, shown in the lobby's footer.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  plugins: [preact()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  // The 3D Shoveltoss pit (src/components/shoveltoss/pitScene.ts) is three.js in a file of its own,
  // about 580 kB (150 kB compressed), fetched only when a 3D pit is shown: big on purpose.
  build: { chunkSizeWarningLimit: 650 },
});
