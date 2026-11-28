import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative paths let the same build run on GitHub Pages, Vercel or a Codespaces preview.
  base: './',
});
