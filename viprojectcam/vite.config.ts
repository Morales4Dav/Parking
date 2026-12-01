import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Modos de compilación:
//   vite build --mode single  → un único HTML autocontenido con el catálogo dentro (demo local, sin servidor)
//   vite build --mode server  → app para el servidor (server/server.mjs): usuarios reales, el catálogo lo da la API
const stamp = new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' });

/** Catálogo embebido: solo en modo local; en modo servidor nunca va dentro del JavaScript público. */
function embeddedCatalog(server: boolean): Plugin {
  const local = resolve(__dirname, 'src/data/catalog.local.json');
  return {
    name: 'embedded-catalog',
    resolveId: (id) => (id === 'virtual:embedded-catalog' ? '\0embedded-catalog' : null),
    load: (id) => {
      if (id !== '\0embedded-catalog') return null;
      if (server || !existsSync(local)) return 'export default null;';
      return `export { default } from ${JSON.stringify(local)};`;
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: mode === 'server' ? '/' : './',
  define: { __BUILD__: JSON.stringify(stamp), __SERVER__: JSON.stringify(mode === 'server') },
  plugins: [react(), embeddedCatalog(mode === 'server'), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: mode === 'single' ? { outDir: 'dist-single', chunkSizeWarningLimit: 20000 } : { chunkSizeWarningLimit: 4000 },
  // En desarrollo con servidor: npm run dev:server (proxy de /api al servidor local)
  server: mode === 'server' ? { proxy: { '/api': 'http://localhost:8080' } } : undefined,
  test: { environment: 'node' },
}) as any);
