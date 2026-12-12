import type { Decorator, Preview } from '@storybook/preact-vite';
// The same fonts and stylesheet as the app (src/main.tsx), so components look as they do on the site,
// on the room's dark background.
import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/bodoni-moda/opsz-italic.css';
import '@fontsource-variable/hanken-grotesk';
import '../src/styles.css';

/**
 * A story's pretend server: what each `/api/...` address answers, by the longest matching path
 * (`parameters.api`). A value is the JSON body; a function gets the request and returns one, or
 * `{ status, body }`. Anything not listed goes to the real network (there's no server in
 * Storybook, so it fails, as an unreachable casino would).
 */
export type ApiAnswer = unknown | ((url: URL, init?: RequestInit) => unknown);
export type Api = Record<string, ApiAnswer>;

let api: Api = {};
const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
  const path = Object.keys(api)
    .filter((p) => url.pathname.startsWith(p))
    .sort((a, b) => b.length - a.length)[0];
  if (path === undefined) return realFetch(input, init);
  const answer = api[path];
  const out = typeof answer === 'function' ? await (answer as (u: URL, i?: RequestInit) => unknown)(url, init) : answer;
  const full = out && typeof out === 'object' && 'status' in out && 'body' in out ? (out as { status: number; body: unknown }) : { status: 200, body: out };
  return new Response(JSON.stringify(full.body), { status: full.status, headers: { 'content-type': 'application/json' } });
};

/**
 * Sets up each story's pretend world before it renders: its server (`parameters.api`) and what
 * this browser has stored (`parameters.storage`: a key's value, or null to clear it). Either can be
 * a function of the story's args, so its controls can change what the server says.
 */
const world: Decorator = (Story, ctx) => {
  // Either may be worked out from the story's controls.
  const pick = <T,>(v: unknown): T | undefined => (typeof v === 'function' ? (v as (args: unknown) => T)(ctx.args) : (v as T | undefined));
  api = pick<Api>(ctx.parameters.api) ?? {};
  for (const [key, value] of Object.entries(pick<Record<string, string | null>>(ctx.parameters.storage) ?? {})) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      /* storage blocked: the component falls back as it would on the site */
    }
  }
  return Story();
};

const preview: Preview = {
  decorators: [world],
  parameters: {
    layout: 'centered',
    controls: { expanded: true },
    // Phone stories pick one of these (globals: { viewport: { value: 'phone' } }): the app's phone
    // styling follows the window's width, not just its box's, so a phone story needs a phone-sized frame.
    viewport: {
      options: {
        phone: { name: 'Phone (390 × 844)', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        smallPhone: { name: 'Small phone (320 × 640)', styles: { width: '320px', height: '640px' }, type: 'mobile' },
        laptop: { name: 'Laptop (1280 × 860)', styles: { width: '1280px', height: '860px' }, type: 'desktop' },
      },
    },
  },
};

export default preview;
