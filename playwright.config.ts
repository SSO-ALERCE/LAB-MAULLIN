import { defineConfig, devices } from '@playwright/test';

// Prueba de punta a punta en MODO DEMOSTRACIÓN (sin Supabase): login → retiro → informe.
// En GitHub Actions usa Chromium; en Windows sin Chromium descargado puede usar Edge: PW_CANAL=msedge npm run test:e2e
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:4173', locale: 'es-CL', timezoneId: 'America/Santiago', ...devices['Pixel 7'], channel: process.env.PW_CANAL },
  webServer: { command: 'npm run build:mock && npx vite preview --mode mock --port 4173 --strictPort', url: 'http://localhost:4173', timeout: 180_000, reuseExistingServer: !process.env.CI },
});
