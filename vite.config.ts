import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Spotify only accepts loopback IPs (not "localhost") as an http redirect address,
// so the dev server runs on http://127.0.0.1:5173.
export default defineConfig({
  plugins: [react()],
  base: '/',
  build: {
    // Tidy output for manual uploads: dist/assets/js, /css, /fonts, /img.
    rolldownOptions: {
      output: {
        entryFileNames: 'assets/js/[name]-[hash].js',
        chunkFileNames: 'assets/js/[name]-[hash].js',
        assetFileNames: (asset) => {
          const name = asset.names?.[0] ?? '';
          if (/\.(woff2?|ttf|otf)$/.test(name)) return 'assets/fonts/[name]-[hash][extname]';
          if (name.endsWith('.css')) return 'assets/css/[name]-[hash][extname]';
          if (/\.(png|jpe?g|svg|gif|webp)$/.test(name)) return 'assets/img/[name]-[hash][extname]';
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: {
    // "._*" files are macOS metadata files created on some drives.
    exclude: ['**/node_modules/**', '**/dist/**', '**/._*'],
  },
});
