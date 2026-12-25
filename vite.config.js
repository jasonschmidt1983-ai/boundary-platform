import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// Shown beside each error report, so a problem can be matched to the build that had it.
const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url))).version + (process.env.GITHUB_SHA ? '+' + process.env.GITHUB_SHA.slice(0, 7) : '');

export default defineConfig({
  plugins: [react()],
  // Relative paths let the same build run on GitHub Pages, Vercel or a Codespaces preview.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
});
