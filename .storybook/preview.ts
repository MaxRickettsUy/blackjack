import type { Preview } from '@storybook/preact-vite';
// The same fonts and stylesheet as the app (src/main.tsx), so components look as they do on the site,
// on the room's dark background.
import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/bodoni-moda/opsz-italic.css';
import '@fontsource-variable/hanken-grotesk';
import '../src/styles.css';

const preview: Preview = {
  parameters: {
    layout: 'centered',
    controls: { expanded: true },
  },
};

export default preview;
