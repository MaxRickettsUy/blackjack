import type { StorybookConfig } from '@storybook/preact-vite';

/**
 * Storybook for the client's components (`pnpm storybook`). It builds with the app's own Vite
 * config (vite.config.ts: Preact, and the release version for the lobby's footer), and finds
 * stories next to their components.
 */
const config: StorybookConfig = {
  framework: '@storybook/preact-vite',
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  // No usage telemetry from this repo.
  core: { disableTelemetry: true },
};

export default config;
