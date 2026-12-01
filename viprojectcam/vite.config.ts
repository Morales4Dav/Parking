import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build --mode single` genera un único HTML autocontenido (se abre con doble clic).
const stamp = new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' });

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILD__: JSON.stringify(stamp) },
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: mode === 'single' ? { outDir: 'dist-single', chunkSizeWarningLimit: 20000 } : {},
  test: { environment: 'node' },
}) as any);
