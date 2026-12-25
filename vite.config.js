import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the built game runs from any sub-path (for example a GitHub Pages project site).
  base: './',
  server: { host: '0.0.0.0', port: 3000, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 3000, allowedHosts: true },
  build: { target: 'es2020', chunkSizeWarningLimit: 1800 },
});
