// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

// https://astro.build/config
export default defineConfig({
  output: 'static',
  site: 'https://devmatheusfernandes.github.io',
  base: '/bible-study',
  integrations: [react()],
});
