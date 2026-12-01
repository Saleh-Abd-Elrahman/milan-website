import { defineConfig } from 'vite';

// GitHub Pages serves the site under /<repo>/ (build and preview); dev, icons and tests stay at /.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/milan-website/' : '/',
}));
