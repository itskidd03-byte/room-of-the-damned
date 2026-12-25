import { defineConfig } from 'vite';
import fs from 'node:fs';

// The build id lives in sync-version.txt. It is baked into the bundle as __APP_VERSION__
// and served to the "Update to latest version" button as version.json.
function readAppVersion() {
  try { return fs.readFileSync(new URL('./sync-version.txt', import.meta.url), 'utf8').trim() || 'dev'; } catch (e) { return 'dev'; }
}
const appVersion = readAppVersion();

function versionManifest(version) {
  const mw = (req, res, next) => {
    const url = (req.url || '').split('?')[0];
    if (url === '/version.json' || url.endsWith('/version.json')) {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ version }));
      return;
    }
    next();
  };
  return {
    name: 'rotd-version-manifest',
    configureServer(server) { server.middlewares.use(mw); },
    configurePreviewServer(server) { server.middlewares.use(mw); },
    generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) }); },
  };
}

export default defineConfig({
  // Relative base so the built game runs from any sub-path (for example a GitHub Pages project site).
  base: './',
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  plugins: [versionManifest(appVersion)],
  server: { host: '0.0.0.0', port: 3000, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 3000, allowedHosts: true },
  build: { target: 'es2020', chunkSizeWarningLimit: 1800 },
});
