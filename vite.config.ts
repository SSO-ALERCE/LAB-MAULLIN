import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base './' permite publicar en GitHub Pages bajo cualquier nombre de repositorio (se usa HashRouter).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Inventario Laboratorio Clínico · Hospital de Maullín',
        short_name: 'Inventario Lab',
        description: 'Control de insumos del Laboratorio Clínico del Hospital de Maullín',
        lang: 'es-CL',
        theme_color: '#0f5f5f',
        background_color: '#f4f6f7',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Los datos (Supabase) nunca se guardan en caché: solo la aplicación.
        navigateFallbackDenylist: [/^\/rest\//, /^\/auth\//],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
