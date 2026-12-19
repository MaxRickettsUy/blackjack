/** The release version from package.json, set at build time by vite.config.ts. */
declare const __APP_VERSION__: string;
/** Short git commit SHA on staging builds (null on production/local), set at build time by vite.config.ts. */
declare const __APP_COMMIT__: string | null;
