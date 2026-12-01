import { defineConfig } from 'vite';

// GitHub Pages serves the site under /<repo>/ (build and preview); dev, icons and tests stay at /.
// pages.yml sets BASE from the repo name, so the same main deploys to any repo.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? process.env.BASE ?? '/milan-website/' : '/',
}));
